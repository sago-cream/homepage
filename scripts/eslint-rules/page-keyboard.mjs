const globalTargets = new Set([
    'window',
    'globalThis',
    'document',
    'document.body',
    'document.documentElement',
    'window.document',
    'globalThis.document',
]);

/** @type {import("eslint").Rule.RuleModule} */
export const pageKeyboardRule = {
    meta: {
        type: 'problem',
        schema: [],
        messages: {
            bypass: 'Handle keys on the owning control or route page shortcuts through usePageKeyboard.',
        },
    },
    create(context) {
        const isGlobal = (node) =>
            globalTargets.has(context.sourceCode.getText(node));
        return {
            CallExpression(node) {
                const { callee } = node;
                const name =
                    callee.type === 'Identifier'
                        ? callee.name
                        : (callee.property?.name ?? callee.property?.value);
                if (
                    name !== 'addEventListener' ||
                    !['keydown', 'keyup', 'keypress'].includes(
                        node.arguments[0]?.value
                    )
                ) {
                    return;
                }
                if (callee.type === 'Identifier' || isGlobal(callee.object)) {
                    context.report({ node, messageId: 'bypass' });
                }
            },
            AssignmentExpression(node) {
                const { left } = node;
                if (
                    left.type === 'MemberExpression' &&
                    isGlobal(left.object) &&
                    ['onkeydown', 'onkeyup', 'onkeypress'].includes(
                        left.property.name ?? left.property.value
                    )
                ) {
                    context.report({ node, messageId: 'bypass' });
                }
            },
        };
    },
};
