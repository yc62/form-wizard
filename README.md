# Vanilla TypeScript Wizard

Part 1 is a framework-free, linear wizard built with TypeScript, Vite, native
HTML validation, and nanostores.

## Run

```bash
npm install
npm run dev
```

Checks:

```bash
npm test
npm run typecheck
npm run build
```

## Use

Each direct child `<section>` is a step:

```html
<div id="wizard" data-title="User Registration">
  <section class="wizard-step" data-name="Personal Info">
    <label>First name <input name="firstName" required minlength="2"></label>
  </section>
  <section class="wizard-step" data-name="Confirmation"></section>
</div>
```

```ts
import { Wizard } from './src/wizard';

const wizard = new Wizard(document.querySelector<HTMLElement>('#wizard')!);
```

The wizard shows one section at a time, adds an indicator and navigation
buttons, keeps input values and selected files while navigating, and disables
Next until the current section is valid. The final button reads Submit.

Values are available through `wizard.valuesStore` and are keyed by step name:

- checkbox: `boolean`
- number input: `number`
- radio group: checked `string`
- file input: `File[]`
- other named controls: `string`

The wizard dispatches bubbling events:

```ts
wizard.element.addEventListener('wizard-step-navigate', (event) => {
  const { from, to, direction } = (event as CustomEvent).detail;
});

wizard.element.addEventListener('wizard-complete', (event) => {
  const { values } = (event as CustomEvent).detail;
});
```

`wizard-step-navigate` contains `{ from, to, direction }`.
`wizard-complete` contains `{ values }`, keyed by step name.
