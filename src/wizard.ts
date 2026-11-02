import { atom, computed, type Store } from 'nanostores';

export type FieldValue = string | number | boolean | File[];
export type StepValues = Record<string, FieldValue>;
export type WizardValues = Record<string, StepValues>;
export type NavigationDirection = 'forward' | 'backward';
export type FieldValidator = (value: FieldValue | undefined, values: StepValues) => boolean;

export interface WizardCompleteDetail {
  values: WizardValues;
}

export interface WizardNavigateDetail {
  from: string;
  to: string;
  direction: NavigationDirection;
}

type FormField = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
type Validator = { validate: FieldValidator; message: string };

const isFormField = (element: Element): element is FormField =>
  element instanceof HTMLInputElement ||
  element instanceof HTMLSelectElement ||
  element instanceof HTMLTextAreaElement;

export class WizardStep {
  readonly element: HTMLElement;
  readonly name: string;
  readonly valuesStore: ReturnType<typeof atom<StepValues>>;
  readonly validityStore: ReturnType<typeof atom<boolean>>;
  private readonly validators = new Map<string, Validator>();
  private readonly touched = new Set<string>();

  constructor(element: HTMLElement) {
    this.element = element;
    this.name = element.dataset.name || element.id || 'Step';
    this.valuesStore = atom<StepValues>({});
    this.validityStore = atom(false);
    this.refresh();
  }

  get fields(): FormField[] {
    return Array.from(this.element.querySelectorAll('input, select, textarea')).filter(isFormField);
  }

  setFieldValidator(name: string, fn: FieldValidator, message: string): void {
    this.validators.set(name, { validate: fn, message });
    this.refresh();
  }

  markTouched(name: string): void {
    this.touched.add(name);
    this.renderErrors();
  }

  refresh(): void {
    this.valuesStore.set(this.collectValues());
    this.validityStore.set(this.isValid());
    this.renderErrors();
  }

  collectValues(): StepValues {
    const values: StepValues = {};
    for (const field of this.fields) {
      if (!field.name) continue;
      if (field instanceof HTMLInputElement && field.type === 'radio') {
        if (field.checked) values[field.name] = field.value;
      } else if (field instanceof HTMLInputElement && field.type === 'checkbox') {
        values[field.name] = field.checked;
      } else if (field instanceof HTMLInputElement && field.type === 'file') {
        values[field.name] = Array.from(field.files || []);
      } else if (field instanceof HTMLInputElement && field.type === 'number') {
        values[field.name] = field.value === '' ? '' : field.valueAsNumber;
      } else {
        values[field.name] = field.value;
      }
    }
    return values;
  }

  isValid(): boolean {
    const values = this.collectValues();
    const radioNames = new Set(
      this.fields
        .filter((field): field is HTMLInputElement => field instanceof HTMLInputElement && field.type === 'radio')
        .map((field) => field.name),
    );
    const nativeValid = this.fields.every((field) => {
      if (field instanceof HTMLInputElement && field.type === 'radio') {
        if (!field.name || !radioNames.has(field.name)) return field.checkValidity();
        return this.fields
          .filter((candidate): candidate is HTMLInputElement =>
            candidate instanceof HTMLInputElement && candidate.type === 'radio' && candidate.name === field.name,
          )
          .some((radio) => radio.checkValidity());
      }
      return field.checkValidity();
    });
    const customValid = Array.from(this.validators.entries()).every(([name, validator]) =>
      validator.validate(values[name], values),
    );
    return nativeValid && customValid;
  }

  private errorFor(field: FormField): string {
    if (!field.checkValidity()) return field.dataset.errorMessage || field.validationMessage;
    const validator = this.validators.get(field.name);
    if (validator && !validator.validate(this.collectValues()[field.name], this.collectValues())) {
      return validator.message;
    }
    return '';
  }

  private renderErrors(): void {
    for (const field of this.fields) {
      const container = field.parentElement;
      if (!container) continue;
      let error = container.querySelector<HTMLElement>('.wizard-error');
      const message = this.touched.has(field.name) ? this.errorFor(field) : '';
      field.classList.toggle('wizard-invalid', Boolean(message));
      if (message) {
        if (!error) {
          error = document.createElement('small');
          error.className = 'wizard-error';
          container.append(error);
        }
        error.textContent = message;
      } else {
        error?.remove();
      }
    }
  }
}

export class Wizard {
  readonly element: HTMLElement;
  readonly currentStepStore: ReturnType<typeof atom<WizardStep>>;
  readonly completedStepsStore: ReturnType<typeof atom<Set<string>>>;
  readonly pathStore: Store<WizardStep[]>;
  readonly valuesStore: Store<WizardValues>;
  readonly steps: WizardStep[];
  private controls!: HTMLElement;
  private indicator!: HTMLElement;

  constructor(element: HTMLElement) {
    this.element = element;
    this.steps = Array.from(element.querySelectorAll<HTMLElement>(':scope > section')).map(
      (section) => new WizardStep(section),
    );
    if (this.steps.length === 0) throw new Error('A wizard must contain at least one section step.');

    this.currentStepStore = atom(this.steps[0]);
    this.completedStepsStore = atom(new Set<string>());
    this.pathStore = computed([this.currentStepStore], () => this.steps);
    this.valuesStore = computed(this.steps.map((step) => step.valuesStore), (...values) =>
      Object.fromEntries(this.steps.map((step, index) => [step.name, values[index]])),
    );

    this.buildChrome();
    this.bindFields();
    this.render();
  }

  get currentStep(): WizardStep {
    return this.currentStepStore.get();
  }

  private buildChrome(): void {
    this.indicator = document.createElement('nav');
    this.indicator.className = 'wizard-indicator';
    this.indicator.setAttribute('aria-label', 'Wizard progress');
    this.element.prepend(this.indicator);

    this.controls = document.createElement('div');
    this.controls.className = 'wizard-controls';
    this.element.append(this.controls);
  }

  private bindFields(): void {
    for (const step of this.steps) {
      for (const field of step.fields) {
        field.addEventListener('blur', () => step.markTouched(field.name));
        field.addEventListener('input', () => {
          step.refresh();
          this.render();
        });
        field.addEventListener('change', () => {
          step.refresh();
          this.render();
        });
      }
    }
  }

  private render(): void {
    for (const step of this.steps) {
      step.element.hidden = step !== this.currentStep;
    }

    this.indicator.replaceChildren();
    for (const step of this.steps) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = step.name;
      button.className = step === this.currentStep ? 'current' : '';
      button.dataset.completed = String(this.completedStepsStore.get().has(step.name));
      button.disabled = !this.completedStepsStore.get().has(step.name) || step === this.currentStep;
      button.addEventListener('click', () => this.goTo(step, 'backward'));
      this.indicator.append(button);
    }

    this.controls.replaceChildren();
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.textContent = 'Previous';
    previous.disabled = this.steps.indexOf(this.currentStep) === 0;
    previous.addEventListener('click', () => this.goTo(this.steps[this.steps.indexOf(this.currentStep) - 1], 'backward'));

    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = this.steps.indexOf(this.currentStep) === this.steps.length - 1 ? 'Submit' : 'Next';
    next.disabled = !this.currentStep.isValid();
    next.addEventListener('click', () => this.advance());
    this.controls.append(previous, next);
  }

  private goTo(step: WizardStep, direction: NavigationDirection): void {
    const from = this.currentStep;
    this.currentStepStore.set(step);
    const completed = new Set(this.completedStepsStore.get());
    completed.add(from.name);
    this.completedStepsStore.set(completed);
    this.element.dispatchEvent(new CustomEvent<WizardNavigateDetail>('wizard-step-navigate', {
      bubbles: true,
      detail: { from: from.name, to: step.name, direction },
    }));
    this.render();
  }

  private advance(): void {
    const currentIndex = this.steps.indexOf(this.currentStep);
    if (currentIndex < this.steps.length - 1) {
      this.goTo(this.steps[currentIndex + 1], 'forward');
      return;
    }

    this.element.dispatchEvent(new CustomEvent<WizardCompleteDetail>('wizard-complete', {
      bubbles: true,
      detail: { values: this.valuesStore.get() },
    }));
  }
}
