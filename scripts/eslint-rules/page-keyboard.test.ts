import { describe, test } from 'bun:test';
import { RuleTester } from 'eslint';

import { pageKeyboardRule } from './page-keyboard.mjs';

RuleTester.describe = describe;
RuleTester.it = test;
new RuleTester().run('page-keyboard', pageKeyboardRule, {
    valid: [
        "input.addEventListener('keydown', handle)",
        "window.addEventListener('resize', handle)",
        "document.addEventListener('pointerdown', handle)",
    ],
    invalid: [
        "addEventListener('keydown', handle)",
        "document.addEventListener('keydown', handle, true)",
        "globalThis.addEventListener('keyup', handle)",
        "window['addEventListener']('keypress', handle)",
        'document.body.onkeydown = handle',
    ].map((code) => ({ code, errors: [{ messageId: 'bypass' }] })),
});
