import { Wizard } from './wizard';
import './styles.css';

const element = document.querySelector<HTMLElement>('#wizard');
if (!element) throw new Error('The demo wizard element is missing.');

const wizard = new Wizard(element);
wizard.element.addEventListener('wizard-complete', (event) => {
  console.log((event as CustomEvent).detail.values);
});
