# Vanilla TypeScript Wizard

This project is a small, framework-free multi-step wizard library. It uses
TypeScript, Vite, native HTML constraint validation, and
[nanostores](https://github.com/nanostores/nanostores). There is no React, Vue,
Lit, or custom-element dependency.

## Running the project

```bash
npm install
npm run dev
```

Quality commands:

```bash
npm test             # Vitest tests in jsdom
npm run typecheck    # strict TypeScript checking
npm run build        # typecheck and Vite production build
```

## Using the wizard

Write ordinary HTML. Each direct child section is a step; `data-name` is the
label used in navigation, events, values, and the summary.

```html
<div id="wizard" data-title="Registration">
  <section class="wizard-step" data-name="Personal">
    <label>First name <input name="firstName" required minlength="2"></label>
  </section>
  <section class="wizard-step" data-name="Confirmation" data-summary></section>
</div>
<script type="module">
  import { Wizard } from './src/wizard';
  const wizard = new Wizard(document.querySelector('#wizard'));
</script>
```

The constructor preserves the original section elements and toggles their
`hidden` property. Therefore browser form state, including selected files,
survives navigation. The library adds an indicator, Previous/Next controls,
validation feedback, and a summary to the wizard element.

### Values and stores

Each `WizardStep` exposes:

* `valuesStore`: a nanostore containing that step's named values.
* `validityStore`: a nanostore containing the current native/custom validity.
* `setFieldValidator(name, fn, message)`: an additional rule for a named field.

`Wizard` exposes `currentStepStore`, `completedStepsStore`, `pathStore`, and
`valuesStore`. Values use these conversions:

* checkbox: `boolean`
* number input: `number` (or an empty string while empty)
* radio group: the checked radio's `string`
* file input: `File[]`
* all other controls: `string`

Use the stores from a UI integration or subscribe with nanostores' normal
`subscribe` API. Derived path and complete-values data are computed stores,
not duplicated mutable state.

### Validation

Use native attributes such as `required`, `pattern`, `min`, `max`, and
`minlength`. The Next button remains disabled until every control in the
current step passes `checkValidity()`. A field receives an inline message only
after it has been blurred. `data-error-message` replaces the browser's
`validationMessage` for that field.

For rules that HTML cannot express:

```ts
accountStep.setFieldValidator(
  'confirmPassword',
  (value, values) => value === values.password,
  'Passwords must match.',
);
```

### Branching

Register a resolver with `wizard.onNextStep(fromStep, fn)`, or put a target
step name/id in `data-next`. If neither is present, page order is used. The
resolution order is intentionally:

1. registered `onNextStep` function;
2. the step's `data-next` attribute;
3. the next section in page order.

The path store and visible indicator recalculate when a choice changes, so an
untaken branch is not presented as part of the current flow. A summary step
(`data-summary`) includes only visited steps on that projected path.

### Events

Events bubble from the wizard element:

```ts
wizard.addEventListener('wizard-step-navigate', (event) => {
  const { from, to, direction } = (event as CustomEvent).detail;
});

wizard.addEventListener('wizard-complete', (event) => {
  const values = (event as CustomEvent).detail.values;
});
```

`wizard-step-navigate` has `{ from, to, direction }`, where direction is
`"forward"` or `"backward"`. `wizard-complete` has
`{ values: Record<string, Record<string, FieldValue>> }`.

## What I learned by studying the code

The most important design decision is to keep the DOM that the page author
provided. Rebuilding each step would make a simple wizard look easy, but it
would lose native control state and make file inputs especially troublesome.
Toggling `hidden` lets the browser remain the source of truth for input values.
It also means that the framework can be a small enhancement layer rather than
a second form implementation.

Native constraint validation is more capable than a hand-written validation
system. `checkValidity()` automatically understands required controls, browser
input types, patterns, ranges, and length constraints. The library only adds
the missing pieces: touched-state presentation, a clearer message override,
and custom validators for relationships between fields. Keeping those roles
separate avoids disagreeing with browser behavior.

The nanostores design also clarified the difference between state and a
projection. A step's values, validity, current step, and visited steps are
state. The projected path and complete values object are derived information,
so computed stores should calculate them rather than storing another copy that
can become stale. The path depends on both navigation and answers, which is why
answer stores are dependencies of the computed path.

Branching is easier to reason about when it has one resolver with explicit
precedence. The resolver is used for the live indicator as well as actual
navigation, so the preview cannot silently disagree with the Next button.
Walking the path with a `Set` also prevents an accidental author-defined cycle
from causing an infinite loop.

Finally, the tests demonstrate that UI behavior is ordinary DOM behavior:
events can be dispatched in jsdom, the native validity API can gate a button,
and custom events can be inspected at their boundary. Testing values,
navigation, all three branch choices, projected indicators, summaries, and
inline feedback gives more confidence than testing only a final screen.
