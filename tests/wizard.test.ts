import { fireEvent } from '@testing-library/dom';
import { Wizard, type WizardValues } from '../src/wizard';

const makeWizard = (body: string): Wizard => {
  document.body.innerHTML = `<div id="wizard">${body}</div>`;
  return new Wizard(document.querySelector<HTMLElement>('#wizard')!);
};

const controls = (): NodeListOf<HTMLButtonElement> =>
  document.querySelectorAll<HTMLButtonElement>('.wizard-controls button');

describe('Part 1 core wizard', () => {
  it('shows one section and creates linear navigation controls', () => {
    const wizard = makeWizard(`
      <section data-name="First"></section>
      <section data-name="Second"></section>`);

    expect(wizard.steps[0].element.hidden).toBe(false);
    expect(wizard.steps[1].element.hidden).toBe(true);
    expect(controls()[0].textContent).toBe('Previous');
    expect(controls()[1].textContent).toBe('Next');
    expect(controls()[0].disabled).toBe(true);
  });

  describe('Part 2 validation feedback', () => {
    it('shows no error before blur, then shows and clears an inline custom message', () => {
      const wizard = makeWizard(`
        <section data-name="Password">
          <label>Password <input name="password" required minlength="8" data-error-message="Use 8 characters."></label>
        </section>`);
      const input = wizard.steps[0].fields[0];

      expect(document.querySelector('.wizard-error')).toBeNull();
      fireEvent.blur(input);
      expect(input.classList.contains('wizard-invalid')).toBe(true);
      expect(document.querySelector('.wizard-error')?.textContent).toBe('Use 8 characters.');
      input.value = 'long enough';
      fireEvent.input(input);
      expect(input.classList.contains('wizard-invalid')).toBe(false);
      expect(document.querySelector('.wizard-error')).toBeNull();
    });

    describe('Part 3 branching and summaries', () => {
      it('uses resolver, data-next, then page order precedence', () => {
        const wizard = makeWizard(`
          <section data-name="Choice"></section>
          <section data-name="Resolver"></section>
          <section data-name="Attribute" data-next="End"></section>
          <section data-name="End"></section>`);
        wizard.onNextStep('Choice', () => wizard.steps[1]);
        expect(wizard.pathStore.get().map((step) => step.name)).toEqual(['Choice', 'Resolver', 'Attribute', 'End']);

        const attributeWizard = makeWizard(`
          <section data-name="Choice" data-next="Target"></section>
          <section data-name="Page Order"></section>
          <section data-name="Target"></section>`);
        expect(attributeWizard.pathStore.get().map((step) => step.name)).toEqual(['Choice', 'Target']);
      });

      it('updates the live indicator when a branch choice changes', () => {
        const wizard = makeWizard(`
          <section data-name="Choice">
            <input name="accountType" type="radio" value="individual" checked>
            <input name="accountType" type="radio" value="business">
          </section>
          <section data-name="Personal" data-next="Account"></section>
          <section data-name="Business" data-next="Account"></section>
          <section data-name="Account"></section>`);
        wizard.onNextStep('Choice', (step) =>
          step.valuesStore.get().accountType === 'business' ? wizard.steps[2] : wizard.steps[1],
        );
        const indicator = (): string[] =>
          Array.from(document.querySelectorAll<HTMLButtonElement>('.wizard-indicator button'))
            .map((button) => button.textContent || '');

        expect(indicator()).toEqual(['Choice', 'Personal', 'Account']);
        const business = wizard.steps[0].fields[1] as HTMLInputElement;
        business.checked = true;
        fireEvent.change(business);
        expect(indicator()).toEqual(['Choice', 'Business', 'Account']);
      });

      it('summarizes only the visited branch and displays completed results', () => {
        const wizard = makeWizard(`
          <section data-name="Choice">
            <input name="accountType" type="radio" value="individual" checked>
            <input name="accountType" type="radio" value="business">
          </section>
          <section data-name="Personal" data-next="Confirmation"><input name="firstName" value="Ada"></section>
          <section data-name="Business" data-next="Confirmation"><input name="companyName" value="Acme"></section>
          <section data-name="Confirmation" data-summary></section>`);
        wizard.onNextStep('Choice', (step) =>
          step.valuesStore.get().accountType === 'business' ? wizard.steps[2] : wizard.steps[1],
        );
        fireEvent.click(controls()[1]);
        fireEvent.click(controls()[1]);

        expect(document.querySelector('.wizard-summary')?.textContent).toContain('Personal');
        expect(document.querySelector('.wizard-summary')?.textContent).not.toContain('Business');
        fireEvent.click(controls()[1]);
        expect(document.querySelector('.wizard-results')?.textContent).toContain('"Personal"');
      });
    });

    it('supports a custom validator with a custom message', () => {
      const wizard = makeWizard(`
        <section data-name="Password">
          <input name="password" value="secret">
          <input name="confirmPassword" value="different">
        </section>`);
      const step = wizard.steps[0];
      step.setFieldValidator(
        'confirmPassword',
        (value, values) => value === values.password,
        'Passwords must match.',
      );

      expect(step.isValid()).toBe(false);
      const confirm = step.fields[1];
      fireEvent.blur(confirm);
      expect(document.querySelector('.wizard-error')?.textContent).toBe('Passwords must match.');
      confirm.value = 'secret';
      fireEvent.input(confirm);
      expect(step.isValid()).toBe(true);
      expect(document.querySelector('.wizard-error')).toBeNull();
    });

    it('uses the password rule in the demo markup', () => {
      document.body.innerHTML = `
        <div id="wizard">
          <section data-name="Password">
            <p class="password-hint">Use at least 8 characters with an uppercase letter, lowercase letter, and number.</p>
            <input name="password" required pattern="(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9]).{8,}"
              data-error-message="Password needs 8 characters, an uppercase letter, a lowercase letter, and a number.">
          </section>
        </div>`;
      const wizard = new Wizard(document.querySelector<HTMLElement>('#wizard')!);
      const input = wizard.steps[0].fields[0];
      fireEvent.blur(input);
      expect(document.querySelector('.password-hint')).not.toBeNull();
      expect(document.querySelector('.wizard-error')?.textContent).toContain('8 characters');
    });
  });

  it('gates Next with native constraint validation', () => {
    const wizard = makeWizard(`
      <section data-name="First"><input name="name" required minlength="2"></section>
      <section data-name="Second"></section>`);
    const input = wizard.steps[0].fields[0];

    expect(controls()[1].disabled).toBe(true);
    input.value = 'Al';
    fireEvent.input(input);
    expect(controls()[1].disabled).toBe(false);
  });

  it('collects every required field type', () => {
    const wizard = makeWizard(`
      <section data-name="Fields">
        <input name="text" value="hello">
        <input name="amount" type="number" value="12">
        <input name="enabled" type="checkbox" checked>
        <input name="choice" type="radio" value="a">
        <input name="choice" type="radio" value="b" checked>
        <input name="upload" type="file">
      </section>`);
    const file = new File(['data'], 'resume.txt');
    const upload = wizard.steps[0].fields.find((field) => field.name === 'upload') as HTMLInputElement;
    Object.defineProperty(upload, 'files', { value: [file] });
    wizard.steps[0].refresh();

    expect(wizard.steps[0].valuesStore.get()).toEqual({
      text: 'hello',
      amount: 12,
      enabled: true,
      choice: 'b',
      upload: [file],
    });
  });

  it('preserves values and files while navigating', () => {
    const wizard = makeWizard(`
      <section data-name="First"><input name="name"></section>
      <section data-name="Second"><input name="upload" type="file"></section>`);
    const name = wizard.steps[0].fields[0];
    const upload = wizard.steps[1].fields[0] as HTMLInputElement;
    const file = new File(['data'], 'resume.txt');

    name.value = 'Ada';
    fireEvent.input(name);
    fireEvent.click(controls()[1]);
    Object.defineProperty(upload, 'files', { value: [file] });
    fireEvent.change(upload);
    fireEvent.click(controls()[0]);

    expect(name.value).toBe('Ada');
    fireEvent.click(controls()[1]);
    expect((wizard.steps[1].valuesStore.get().upload as File[])[0]).toBe(file);
  });

  it('lists all steps, marks completed steps, and allows completed-step jumps', () => {
    const wizard = makeWizard(`
      <section data-name="First"></section>
      <section data-name="Second"></section>
      <section data-name="Third"></section>`);
    const indicator = (): HTMLButtonElement[] =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('.wizard-indicator button'));

    expect(indicator().map((button) => button.textContent)).toEqual(['First', 'Second', 'Third']);
    fireEvent.click(controls()[1]);
    expect(indicator()[0].dataset.completed).toBe('true');
    expect(indicator()[0].disabled).toBe(false);
    fireEvent.click(indicator()[0]);
    expect(wizard.currentStep.name).toBe('First');
  });

  it('dispatches navigation and completion events with all values', () => {
    const wizard = makeWizard(`
      <section data-name="First"><input name="name" value="Ada"></section>
      <section data-name="Last"><input name="age" type="number" value="36"></section>`);
    const navigation: Array<Record<string, string>> = [];
    let completed: WizardValues | undefined;
    wizard.element.addEventListener('wizard-step-navigate', (event) => {
      navigation.push((event as CustomEvent<Record<string, string>>).detail);
    });
    wizard.element.addEventListener('wizard-complete', (event) => {
      completed = (event as CustomEvent<{ values: WizardValues }>).detail.values;
    });

    fireEvent.click(controls()[1]);
    fireEvent.click(controls()[1]);

    expect(navigation).toEqual([{ from: 'First', to: 'Last', direction: 'forward' }]);
    expect(completed).toEqual({ First: { name: 'Ada' }, Last: { age: 36 } });
  });
});

it('uses page order when no resolver or data-next is provided', () => {
  const wizard = makeWizard(`
    <section data-name="One"></section>
    <section data-name="Two"></section>`);

  expect(wizard.pathStore.get().map((step) => step.name)).toEqual(['One', 'Two']);
});

it('dispatches a bubbling backward navigation event', () => {
  const wizard = makeWizard(`
    <section data-name="One"></section>
    <section data-name="Two"></section>`);
  const parent = document.createElement('div');
  parent.append(wizard.element);
  document.body.append(parent);
  let detail: Record<string, string> | undefined;
  parent.addEventListener('wizard-step-navigate', (event) => {
    detail = (event as CustomEvent<Record<string, string>>).detail;
  });

  fireEvent.click(controls()[1]);
  fireEvent.click(controls()[0]);

  expect(detail).toEqual({ from: 'Two', to: 'One', direction: 'backward' });
});
