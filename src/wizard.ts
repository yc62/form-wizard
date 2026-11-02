import { atom, computed, type Store } from 'nanostores';

export type FieldValue = string | number | boolean | File[];
export type StepValues = Record<string, FieldValue>;
export type WizardValues = Record<string, StepValues>;
export type NavigationDirection = 'forward' | 'backward';
export type FieldValidator = (value: FieldValue | undefined, values: StepValues) => boolean;
export type NextStepResolver = (step: WizardStep) => WizardStep | string | null;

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
  private readonly resolvers = new Map<string, NextStepResolver>();
  private readonly visited = new Set<string>();
  private controls!: HTMLElement;
  private indicator!: HTMLElement;
  private completed = false;

  constructor(element: HTMLElement) {
    this.element = element;
    this.steps = Array.from(element.querySelectorAll<HTMLElement>(':scope > section')).map(
      (section) => new WizardStep(section),
    );
    if (this.steps.length === 0) throw new Error('A wizard must contain at least one section step.');

    this.currentStepStore = atom(this.steps[0]);
    this.completedStepsStore = atom(new Set<string>());
    this.pathStore = computed(
      [this.currentStepStore, ...this.steps.map((step) => step.valuesStore)],
      () => this.projectedPath(),
    );
    this.valuesStore = computed(this.steps.map((step) => step.valuesStore), (...values) =>
      Object.fromEntries(this.steps.map((step, index) => [step.name, values[index]])),
    );

    this.buildChrome();
    this.bindFields();
    this.visited.add(this.steps[0].name);
    this.render();
  }

  get currentStep(): WizardStep {
    return this.currentStepStore.get();
  }

  onNextStep(fromStep: WizardStep | string, fn: NextStepResolver): void {
    const name = typeof fromStep === 'string' ? fromStep : fromStep.name;
    this.resolvers.set(name, fn);
    this.render();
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

  /**
   * Choose the next step using a registered resolver first, then data-next,
   * and finally the next section in page order.
   */
  private nextStep(step: WizardStep): WizardStep | null {
    const resolver = this.resolvers.get(step.name);
    const candidate = resolver ? resolver(step) : step.element.dataset.next ?? null;
    if (candidate instanceof WizardStep) return candidate;
    if (typeof candidate === 'string') {
      return this.steps.find((item) => item.name === candidate || item.element.id === candidate) || null;
    }
    return this.steps[this.steps.indexOf(step) + 1] || null;
  }

  private projectedPath(): WizardStep[] {
    const path: WizardStep[] = [];
    const seen = new Set<WizardStep>();
    let step: WizardStep | null = this.steps[0];
    while (step && !seen.has(step)) {
      path.push(step);
      seen.add(step);
      if (step.element.hasAttribute('data-summary')) break;
      step = this.nextStep(step);
    }
    return path;
  }

  private render(): void {
    const path = this.projectedPath();
    const visibleSteps = new Set([...path, ...this.steps.filter((step) => this.visited.has(step.name))]);
    for (const step of this.steps) {
      step.element.hidden = step !== this.currentStep;
    }

    this.indicator.replaceChildren();
    for (const step of this.steps) {
      if (!visibleSteps.has(step)) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = step.name;
      button.className = step === this.currentStep ? 'current' : '';
      const completed = this.completedStepsStore.get().has(step.name);
      button.dataset.completed = String(completed);
      button.disabled = !completed || step === this.currentStep;
      button.addEventListener('click', () => this.goTo(step, 'backward'));
      this.indicator.append(button);
    }

    this.controls.replaceChildren();
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.textContent = 'Previous';
    const currentPathIndex = path.indexOf(this.currentStep);
    previous.disabled = currentPathIndex <= 0;
    previous.addEventListener('click', () => this.goTo(path[currentPathIndex - 1], 'backward'));

    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = !this.nextStep(this.currentStep) ? 'Submit' : 'Next';
    next.disabled = !this.currentStep.isValid();
    next.addEventListener('click', () => this.advance());
    this.controls.append(previous, next);
    if (this.currentStep.element.hasAttribute('data-summary')) this.renderSummary(path);
  }

  private renderSummary(path: WizardStep[]): void {
    const summary = this.currentStep.element;
    summary.querySelector('.wizard-summary')?.remove();
    summary.querySelector('.wizard-results')?.remove();
    const list = document.createElement('div');
    list.className = 'wizard-summary';
    for (const step of path.filter((item) => this.visited.has(item.name) && item !== this.currentStep)) {
      const group = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = step.name;
      group.append(heading);
      const values = document.createElement('dl');
      for (const [key, value] of Object.entries(step.valuesStore.get())) {
        const label = document.createElement('dt');
        label.textContent = key;
        const detail = document.createElement('dd');
        detail.textContent = Array.isArray(value) ? value.map((file) => file.name).join(', ') : String(value);
        values.append(label, detail);
      }
      group.append(values);
      list.append(group);
    }
    summary.append(list);
    if (this.completed) {
      const results = document.createElement('pre');
      results.className = 'wizard-results';
      results.textContent = JSON.stringify(this.valuesStore.get(), null, 2);
      summary.append(results);
    }
  }

  private goTo(step: WizardStep, direction: NavigationDirection): void {
    const from = this.currentStep;
    this.currentStepStore.set(step);
    this.visited.add(step.name);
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
    const next = this.nextStep(this.currentStep);
    if (next) {
      this.goTo(next, 'forward');
      return;
    }

    this.completed = true;
    this.render();
    this.element.dispatchEvent(new CustomEvent<WizardCompleteDetail>('wizard-complete', {
      bubbles: true,
      detail: { values: this.valuesStore.get() },
    }));
  }
}
