# Vanilla TypeScript Wizard — Parts 1–3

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

## Validation feedback

Fields show an error only after blur. Native HTML constraints such as
`required`, `pattern`, and `minlength` control validity. Use
`data-error-message` to replace a browser message:

```html
<input name="password" required data-error-message="Use a stronger password.">
```

For cross-field rules, register a validator:

```ts
step.setFieldValidator(
  'confirmPassword',
  (value, values) => value === values.password,
  'Passwords must match.',
);
```

## Branching and summaries

Register a next-step function, use `data-next`, or rely on page order. The
precedence is: `onNextStep`, then `data-next`, then the next section.

```ts
wizard.onNextStep('Account Type', (step) =>
  step.valuesStore.get().accountType === 'business'
    ? 'Business Details'
    : 'Personal Information',
);
```

The indicator follows the projected path and updates when answers change. A
`data-summary` step lists visited values, and the completed `valuesStore` is
also displayed on that step after Submit.

## What I learned by studying the code

The wizard keeps the original section elements and toggles `hidden` instead of
rebuilding them. That preserves browser-owned form state, including selected
files, while navigation changes only which step is visible.

Native constraint validation is used for required fields, patterns, lengths,
types, and ranges. The library adds only the feedback layer and custom
cross-field validators, so it does not duplicate browser validation rules.

Nanostores separate state from derived data. Each step owns its values and
validity, while the wizard computes its complete values object and projected
branch path from those stores. This keeps changes observable without adding a
UI framework.

Branching has one documented precedence order, and the same resolver drives
both the Next button and the live indicator. That prevents the progress bar
from displaying a path that differs from the path navigation will take.

The tests use jsdom to exercise real DOM events, native validity, custom
events, file values, branching, and summary rendering. Testing these
boundaries makes the framework behavior easier to explain and maintain.
