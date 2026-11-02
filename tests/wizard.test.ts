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
