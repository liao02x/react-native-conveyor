/**
 * Normalizes a worklet function's `__closure` when a cloud packager (such as
 * Expo Snack's Snackager) pre-compiles npm packages with Reanimated 3's Babel
 * plugin (`fn.__closure = { key: value }` plain Object) while the host runtime
 * runs Reanimated 4 (`react-native-worklets`, which expects `fn.__closure` to
 * support `[...fn.__closure]` iteration and array-like `.length` / `.every`
 * dependency comparison).
 *
 * - In standard Metro apps on Reanimated 4, `Array.isArray(closure)` is `true`,
 *   making this an immediate no-op.
 * - Added properties are non-enumerable (`Object.defineProperty` defaults to
 *   `enumerable: false`), keeping `Object.entries(closure)` and
 *   `Object.values(closure)` untouched for Native JSI worklet serialization and
 *   Web mapper input extraction.
 */
export function normalizeWorkletClosure<
  T extends (...args: never[]) => unknown,
>(fn: T): T {
  const closure = (fn as unknown as { __closure?: Record<string, unknown> })
    .__closure;
  if (
    closure &&
    typeof closure === 'object' &&
    !Array.isArray(closure) &&
    typeof (closure as unknown as Iterable<unknown>)[Symbol.iterator] !==
      'function' &&
    !Object.isFrozen(closure)
  ) {
    const values = Object.values(closure);
    Object.defineProperty(closure, Symbol.iterator, {
      configurable: true,
      value: () => values[Symbol.iterator](),
    });
    Object.defineProperty(closure, 'length', {
      configurable: true,
      value: values.length,
    });
    Object.defineProperty(closure, 'every', {
      configurable: true,
      value: values.every.bind(values),
    });
    for (let i = 0; i < values.length; i++) {
      Object.defineProperty(closure, i, {
        configurable: true,
        value: values[i],
      });
    }
  }
  return fn;
}
