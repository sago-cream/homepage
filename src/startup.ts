import { installStartupKeyboard } from './utils/startupHotkey';

installStartupKeyboard(
    document.currentScript?.hasAttribute('data-auth') === true
);
