# Vanilla TypeScript Wizard — Part 1

This project implements Part 1 of the wizard assignment: a small,
framework-free, linear wizard using vanilla TypeScript, Vite, native HTML
validation, and nanostores.

## Run it

```bash
npm install
npm run dev
```

Validation commands:

```bash
npm test
npm run typecheck
npm run build
```

## HTML

Each direct child `<section>` of the wizard element is a step:

```html
<div id="wizard" data-title="User Registration">
  <section class="wizard-step" data-name="Personal Info">
    <label>
      First Name
      <input name="firstName" required minlength="2">
    </label>
  </section>
  <section class="wizard-step" data-name="Confirmation"></section>
</div>
```

Create the wizard with:

```ts
import { Wizard } from './src/wizard';

const wizard = new Wizard(document.querySelector<HTMLElement>('#wizard')!);
```

The wizard keeps the original sections in the DOM and toggles `hidden`, so
typed values and selected files survive navigation. It adds a step indicator,
Previous and Next controls, and a Submit control on the last step. The Next
button is disabled until every field in the current section passes the native
Constraint Validation API.

## Step values

Each step has a `valuesStore` nanostore. The wizard has a computed
`valuesStore` keyed by step name. Values are collected as follows:

* checkboxes become `boolean`;
* number inputs become `number`;
* radio groups become the checked value;
* file inputs become `File[]`;
* all other named controls become `string`.

The `currentStepStore`, `completedStepsStore`, and value stores are atoms or
computed stores. No second copy of the input DOM is created.

## Events

Both events bubble from the wizard element:

```ts
wizard.element.addEventListener('wizard-step-navigate', (event) => {
  const { from, to, direction } = (event as CustomEvent).detail;
});

wizard.element.addEventListener('wizard-complete', (event) => {
  const { values } = (event as CustomEvent).detail;
});
```

`wizard-step-navigate` contains `{ from, to, direction }`, where direction is
`"forward"` or `"backward"`. `wizard-complete` contains
`{ values }`, with values keyed by step name.

## What I learned by studying the code

The wizard does not rebuild sections while navigating. It keeps the
page-author's elements and only changes their `hidden` property. This is
important because the browser owns the live state of form controls, including
the selected file list. Rebuilding a section would replace that state.

Native HTML validation is the right tool for Part 1. The library calls
`checkValidity()` instead of duplicating rules for `required`, `minlength`,
`type="email"`, and other HTML constraints. The result directly controls the
Next button, so the browser's validation behavior remains the source of truth.

The value collector has to inspect input types rather than treating every
control as a string. Checkboxes represent a boolean, number inputs expose a
numeric value, radio buttons represent one selected value, and file inputs
contain a list of `File` objects. These conversions make the completion
payload useful to application code.

The step indicator has two separate concepts: the current step and completed
steps. The current step is highlighted, while a step is marked complete only
after navigation leaves it. That makes completed indicator buttons safe jump
targets without incorrectly marking a step complete merely because it was
shown.

The stores keep navigation and values observable without introducing a UI
framework. Each step owns its current values and validity, while the wizard's
complete values object is computed from those step stores. This keeps the
state modular and ensures the completion event can provide all collected data
in one predictable shape.
