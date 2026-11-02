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

The first thing I learned was not to rebuild the steps. I only hide and show
the original sections. That leaves the browser in charge of the form controls,
so text stays in place and selected files do not disappear when you move
backward.

I also decided not to write a second validation system. The browser already
knows how to handle `required`, patterns, lengths, input types, and ranges. My
code checks that result and adds the messages the user sees. Custom validators
fill the gaps for rules such as matching two passwords.

Nanostores make the state easier to follow. A step owns its values and
validity. The wizard derives the complete values object and the projected path
from those stores instead of keeping extra copies that could get out of sync.

Branching has one clear order: a registered function wins, then `data-next`,
then page order. I use that same decision when drawing the indicator and when
handling Next. If those two parts used different rules, the progress bar could
promise a path the wizard would not actually take.

The jsdom tests were useful because they exercise the same DOM events the
browser uses. They cover native validity, custom events, file values, branch
changes, summaries, and navigation. That makes it much easier to see whether
the framework works as intended instead of trusting a screenshot.
