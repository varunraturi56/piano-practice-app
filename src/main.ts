import { APP_NAME } from './app_info';

const heading = document.querySelector<HTMLHeadingElement>('#app-name');
if (heading) {
  heading.textContent = APP_NAME;
}
