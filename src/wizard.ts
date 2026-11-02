import { atom, computed, type Store } from 'nanostores';

export type FieldValue = string | number | boolean | File[];
export type StepValues = Record<string, FieldValue>;
export type WizardValues = Record<string, StepValues>;
export type NavigationDirection = 'forward' | 'backward';
export type NextStepResolver = (step: WizardStep) => WizardStep | string | null;
export type FieldValidator = (value: FieldValue, values: StepValues) => boolean;

export interface WizardCompleteDetail {
  values: WizardValues;
}

export interface WizardNavigateDetail {
  from: string;
  to: string;
  direction: NavigationDirection;
}

const isInput = (element: Element): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement =>
  element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement;

export class WizardStep {
  readonly element: HTMLElement;
  readonly name: string;
  readonly valuesStore: ReturnType<typeof atom<StepValues>>;
  readonly validityStore: ReturnType<typeof atom<boolean>>;
  private readonly validators = new Map<string, { validate: FieldValidator; message: string }>();
  private readonly touched = new Set<string>();

  constructor(element: HTMLElement) {
    this.element = element;
    this.name = element.dataset.name || element.id || 'Step';
    this.valuesStore = atom<StepValues>({});
    this.validityStore = atom(false);
    this.refresh();
  }

  setFieldValidator(name: string, fn: FieldValidator, message: string): void {
    this.validators.set(name, { validate: fn, message });
    this.refresh();
  }

  get fields(): Array<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> {
    return Array.from(this.element.querySelectorAll('input, select, textarea')).filter(isInput);
  }

  markTouched(field: string): void {
    this.touched.add(field);
    this.renderErrors();
  }

  refresh(): void {
    const values = this.collectValues();
    this.valuesStore.set(values);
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
    return this.fields.every((field) => {
      if (!field.checkValidity()) return false;
      const custom = this.validators.get(field.name);
      return !custom || custom.validate(values[field.name] ?? '', values);
    });
  }

  private errorFor(field: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
    if (!field.checkValidity()) return field.dataset.errorMessage || field.validationMessage;
    const custom = this.validators.get(field.name);
    if (custom && !custom.validate(this.collectValues()[field.name] ?? '', this.collectValues())) return custom.message;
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

  constructor(element: HTMLElement) {
    this.element = element;
    this.steps = Array.from(element.querySelectorAll<HTMLElement>(':scope > .wizard-step, :scope > section')).map(
      (section) => new WizardStep(section),
    );
    if (this.steps.length === 0) throw new Error('A wizard must contain at least one step.');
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
    this.steps[0].element.hidden = false;
    this.visited.add(this.steps[0].name);
    this.render();
  }

  onNextStep(fromStep: WizardStep | string, fn: NextStepResolver): void {
    const name = typeof fromStep === 'string' ? fromStep : fromStep.name;
    this.resolvers.set(name, fn);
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

  /**
   * Resolve the next step in the documented precedence order: registered
   * resolver, data-next, then the next step in page order.
   */
  private nextStep(step: WizardStep): WizardStep | null {
    const resolver = this.resolvers.get(step.name);
    const candidate = resolver?.(step) ?? step.element.dataset.next ?? null;
    if (candidate instanceof WizardStep) return candidate;
    if (typeof candidate === 'string') return this.steps.find((item) => item.name === candidate || item.element.id === candidate) || null;
    const index = this.steps.indexOf(step);
    return this.steps[index + 1] || null;
  }

  private projectedPath(): WizardStep[] {
    const path: WizardStep[] = [];
    let step: WizardStep | null = this.steps[0];
    const seen = new Set<WizardStep>();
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
    for (const step of this.steps) step.element.hidden = step !== this.currentStep;
    this.indicator.replaceChildren();
    for (const step of path) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = step.name;
      button.className = step === this.currentStep ? 'current' : '';
      button.disabled = !this.visited.has(step.name) || step === this.currentStep;
      button.addEventListener('click', () => this.goTo(step));
      this.indicator.append(button);
    }
    this.controls.replaceChildren();
    const previous = document.createElement('button');
    previous.type = 'button';
    previous.textContent = 'Previous';
    previous.disabled = path.indexOf(this.currentStep) <= 0;
    previous.addEventListener('click', () => this.goTo(path[path.indexOf(this.currentStep) - 1], 'backward'));
    const next = document.createElement('button');
    next.type = 'button';
    next.textContent = this.nextStep(this.currentStep) ? 'Next' : 'Submit';
    next.disabled = !this.currentStep.isValid();
    next.addEventListener('click', () => this.advance());
    this.controls.append(previous, next);
    if (this.currentStep.element.hasAttribute('data-summary')) this.renderSummary();
  }

  private renderSummary(): void {
    const summary = this.currentStep.element;
    summary.querySelector('.wizard-summary')?.remove();
    const list = document.createElement('div');
    list.className = 'wizard-summary';
    for (const step of this.projectedPath().filter((item) => this.visited.has(item.name) && !item.element.hasAttribute('data-summary'))) {
      const group = document.createElement('section');
      group.innerHTML = `<h3>${step.name}</h3>`;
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
  }

  private goTo(step: WizardStep, direction: NavigationDirection = 'forward'): void {
    if (!step) return;
    const from = this.currentStep;
    this.currentStepStore.set(step);
    this.visited.add(step.name);
    this.completedStepsStore.set(new Set(this.visited));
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
    this.element.dispatchEvent(new CustomEvent<WizardCompleteDetail>('wizard-complete', {
      bubbles: true,
      detail: { values: this.valuesStore.get() },
    }));
  }
}
