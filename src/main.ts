import { Wizard } from './wizard';
import './styles.css';

const element = document.querySelector<HTMLElement>('#wizard');
if (!element) throw new Error('The demo wizard element is missing.');

const wizard = new Wizard(element);
const accountType = wizard.steps.find((step) => step.name === 'Account type');
const accountSetup = wizard.steps.find((step) => step.name === 'Account setup');
const personal = wizard.steps.find((step) => step.name === 'Personal information');
const business = wizard.steps.find((step) => step.name === 'Business details');

if (accountType && personal && business && accountSetup) {
  wizard.onNextStep(accountType, () => accountType.valuesStore.get().accountType === 'business' ? business : personal);
  accountSetup.setFieldValidator(
    'confirmPassword',
    (value, values) => value === values.password,
    'Passwords must match.',
  );
}
