import { fireEvent } from '@testing-library/dom';
import { Wizard, type WizardValues } from '../src/wizard';

const makeWizard = (body: string): Wizard => {
  document.body.innerHTML = `<div id="wizard">${body}</div>`;
  return new Wizard(document.querySelector<HTMLElement>('#wizard')!);
};

const nextButton = (): HTMLButtonElement => Array.from(document.querySelectorAll<HTMLButtonElement>('.wizard-controls button'))[1];

describe('Wizard', () => {
  it('collects strings, numbers, booleans, radios, and files', () => {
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
    const input = document.querySelector<HTMLInputElement>('input[name="upload"]')!;
    Object.defineProperty(input, 'files', { value: [file] });
    wizard.steps[0].refresh();
    expect(wizard.steps[0].valuesStore.get()).toEqual({
      text: 'hello', amount: 12, enabled: true, choice: 'b', upload: [file],
    });
  });

  it('gates navigation and shows inline validation after blur', () => {
    const wizard = makeWizard(`
      <section data-name="First"><input name="name" required minlength="2" data-error-message="Enter two letters."></section>
      <section data-name="Second"><input name="done"></section>`);
    expect(nextButton().disabled).toBe(true);
    const input = document.querySelector<HTMLInputElement>('input[name="name"]')!;
    fireEvent.blur(input);
    expect(document.querySelector('.wizard-error')?.textContent).toBe('Enter two letters.');
    fireEvent.input(input, { target: { value: 'Al' } });
    expect(nextButton().disabled).toBe(false);
    expect(document.querySelector('.wizard-error')).toBeNull();
  });

  it('navigates, preserves values, and emits completion values', () => {
    const wizard = makeWizard(`
      <section data-name="First"><input name="name" value="Ada"></section>
      <section data-name="Last"><input name="age" type="number" value="36"></section>`);
    let detail: WizardValues | undefined;
    wizard.element.addEventListener('wizard-complete', (event) => {
      detail = (event as CustomEvent<{ values: WizardValues }>).detail.values;
    });
    fireEvent.click(nextButton());
    expect(wizard.currentStep.name).toBe('Last');
    fireEvent.click(Array.from(document.querySelectorAll<HTMLButtonElement>('.wizard-controls button'))[0]);
    expect(document.querySelector<HTMLInputElement>('input[name="name"]')?.value).toBe('Ada');
    fireEvent.click(nextButton());
    fireEvent.click(nextButton());
    expect(detail).toEqual({ First: { name: 'Ada' }, Last: { age: 36 } });
  });

  it('supports resolver, data-next, and page-order branching', () => {
    const wizard = makeWizard(`
      <section data-name="Choice"><input name="route" value="resolver"></section>
      <section data-name="Resolver"></section>
      <section data-name="Data" data-next="End"></section>
      <section data-name="End"></section>`);
    wizard.onNextStep('Choice', () => wizard.steps[1]);
    expect(wizard.pathStore.get().map((step) => step.name)).toEqual(['Choice', 'Resolver', 'Data', 'End']);
    const data = wizard.steps[2];
    expect(data.element.dataset.next).toBe('End');
    const pageOrder = makeWizard('<section data-name="One"></section><section data-name="Two"></section>');
    expect(pageOrder.pathStore.get().map((step) => step.name)).toEqual(['One', 'Two']);
  });

  it('updates projected indicator and summary for the chosen branch', () => {
    const wizard = makeWizard(`
      <section data-name="Choice">
        <input name="route" type="radio" value="personal" checked>
        <input name="route" type="radio" value="business">
      </section>
      <section data-name="Personal" data-next="End"></section>
      <section data-name="Business" data-next="End"></section>
      <section data-name="End" data-summary></section>`);
    wizard.onNextStep('Choice', (step) => step.valuesStore.get().route === 'business' ? wizard.steps[2] : wizard.steps[1]);
    expect(Array.from(document.querySelectorAll('.wizard-indicator button')).map((button) => button.textContent))
      .toEqual(['Choice', 'Personal', 'End']);
    const business = document.querySelector<HTMLInputElement>('input[value="business"]')!;
    fireEvent.change(business, { target: { checked: true } });
    expect(Array.from(document.querySelectorAll('.wizard-indicator button')).map((button) => button.textContent))
      .toEqual(['Choice', 'Business', 'End']);
    fireEvent.click(nextButton());
    fireEvent.click(nextButton());
    expect(document.querySelector('.wizard-summary')?.textContent).not.toContain('Personal');
    expect(document.querySelector('.wizard-summary')?.textContent).toContain('Business');
  });

  it('supports custom field validators', () => {
    const wizard = makeWizard('<section data-name="Password"><input name="password" value="a"><input name="confirm" value="b"></section>');
    wizard.steps[0].setFieldValidator('confirm', (value, values) => value === values.password, 'Passwords must match.');
    expect(wizard.steps[0].isValid()).toBe(false);
    wizard.steps[0].element.querySelector<HTMLInputElement>('input[name="confirm"]')!.value = 'a';
    wizard.steps[0].refresh();
    expect(wizard.steps[0].isValid()).toBe(true);
  });
});
