import { Wizard } from './wizard';
import './styles.css';

const element = document.querySelector<HTMLElement>('#wizard');
if (!element) throw new Error('The demo wizard element is missing.');

const wizard = new Wizard(element);
const accountType = wizard.steps.find((step) => step.name === 'Account Type');
const personal = wizard.steps.find((step) => step.name === 'Personal Information');
const business = wizard.steps.find((step) => step.name === 'Business Details');

if (accountType && personal && business) {
  wizard.onNextStep(accountType, () =>
    accountType.valuesStore.get().accountType === 'business' ? business : personal,
  );
}
