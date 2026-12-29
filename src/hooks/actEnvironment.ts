/** Enable React act warnings for this test, then restore the runner's setting. */
export const enableActEnvironment = (): (() => void) => {
    const key = 'IS_REACT_ACT_ENVIRONMENT';
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.assign(globalThis, { [key]: true });
    return () => {
        if (original) {
            Object.defineProperty(globalThis, key, original);
        } else {
            Reflect.deleteProperty(globalThis, key);
        }
    };
};
