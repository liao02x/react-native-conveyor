import { approach, clamp, clampFrameDt, MAX_FRAME_DT_MS, wrap } from '../math';
import { normalizeWorkletClosure } from '../workletCompat';

describe('wrap', () => {
  it('keeps values within [0, period) across positive and negative ranges', () => {
    expect(wrap(0, 100)).toBe(0);
    expect(wrap(42.5, 100)).toBe(42.5);
    expect(wrap(100, 100)).toBe(0);
    expect(wrap(250, 100)).toBe(50);
    expect(wrap(-10, 100)).toBe(90);
    expect(wrap(-250, 100)).toBe(50);
    expect(wrap(-100, 100)).toBe(0);
  });

  it('normalizes -0 and sub-ULP negative numbers without ever returning period', () => {
    expect(Object.is(wrap(-0, 100), 0)).toBe(true);
    const tinyNeg = -1e-16;
    const wrapped = wrap(tinyNeg, 300);
    expect(wrapped).toBeGreaterThanOrEqual(0);
    expect(wrapped).toBeLessThan(300);
  });

  it('handles degenerate periods and non-finite inputs safely', () => {
    expect(wrap(50, 0)).toBe(0);
    expect(wrap(50, -20)).toBe(0);
    expect(wrap(Number.NaN, 100)).toBe(0);
    expect(wrap(Number.POSITIVE_INFINITY, 100)).toBe(0);
    expect(wrap(10, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('clamp', () => {
  it('clamps to [min, max] and handles inverted bounds', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(25, 0, 10)).toBe(10);
    expect(clamp(5, 10, 4)).toBe(10);
    expect(Object.is(clamp(-0, 0, 10), 0)).toBe(true);
  });
});

describe('approach', () => {
  it('is frame-rate independent before snapping', () => {
    const oneStep = approach(0, 100, 0.016, 0.2, 0.001);
    const mid = approach(0, 100, 0.008, 0.2, 0.001);
    const twoSteps = approach(mid, 100, 0.008, 0.2, 0.001);
    expect(twoSteps).toBeCloseTo(oneStep, 10);
  });

  it('snaps cleanly to target within snapEps', () => {
    expect(approach(99.97, 100, 0.016, 0.2, 0.05)).toBe(100);
    expect(Object.is(approach(-0.2, 0, 0.016, 0.2, 0.5), 0)).toBe(true);
  });
});

describe('clampFrameDt', () => {
  it('returns 0 on first frame (null) or non-positive dt and caps large hitches', () => {
    expect(clampFrameDt(null)).toBe(0);
    expect(clampFrameDt(undefined)).toBe(0);
    expect(clampFrameDt(0)).toBe(0);
    expect(clampFrameDt(-8)).toBe(0);
    expect(clampFrameDt(16.67)).toBeCloseTo(16.67);
    expect(clampFrameDt(2000)).toBe(MAX_FRAME_DT_MS);
    expect(clampFrameDt(2000, 32)).toBe(32);
  });

  it('compiles all UI-runtime worklets with zero uncaptured free identifiers', () => {
    // Regression & static-analysis test: compiles every worklet module with `babel-preset-expo`
    // and inspects the AST of every generated `_worklet_*_init_data.code` string to guarantee
    // 100% of referenced identifiers are either local bindings (including `this.__closure` destructuring
    // in the body scope) or standard Hermes ECMAScript globals — catching default-param scope bugs too.
    const ALLOWED_UI_GLOBALS = new Set([
      'Math',
      'Number',
      'Boolean',
      'Object',
      'Array',
      'String',
      'undefined',
      'NaN',
      'Infinity',
    ]);

    const nodeRequire = require as unknown as {
      (id: string): {
        transformFileSync: (
          filename: string,
          opts: { presets: string[] },
        ) => { code?: string | null } | null;
        traverse: (
          ast: unknown,
          visitor: {
            ReferencedIdentifier?: (path: {
              node: { name: string };
              scope: { hasBinding: (name: string) => boolean };
            }) => void;
          },
        ) => void;
        parseSync: (code: string) => unknown;
      };
      resolve: (id: string, options?: { paths?: string[] }) => string;
    };
    const babel = nodeRequire('@babel/core');
    const preset = nodeRequire.resolve('babel-preset-expo', {
      paths: [nodeRequire.resolve('expo/package.json')],
    });

    let auditedWorklets = 0;
    for (const file of ['math.ts', 'engine.ts', 'useConveyorEngine.ts', 'useConveyorPan.ts']) {
      const transformed = babel.transformFileSync(
        nodeRequire.resolve(`../${file}`),
        { presets: [preset] },
      );
      const code = transformed?.code ?? '';
      const codeMatches = [...code.matchAll(/code:\s*"(\(function [^"]+)"/g)];
      expect(codeMatches.length).toBeGreaterThan(0);

      for (const [, rawWorkletLiteral] of codeMatches) {
        auditedWorklets++;
        const workletSource = JSON.parse(`"${rawWorkletLiteral}"`) as string;
        const header = workletSource.slice(0, workletSource.indexOf('{'));
        expect(header).not.toContain('=');

        const freeIdentifiers: string[] = [];
        const ast = babel.parseSync(workletSource);
        babel.traverse(ast, {
          ReferencedIdentifier(path) {
            const { name } = path.node;
            if (!path.scope.hasBinding(name) && !ALLOWED_UI_GLOBALS.has(name)) {
              freeIdentifiers.push(`${file}: ${name}`);
            }
          },
        });
        expect(freeIdentifiers).toEqual([]);
      }
    }
    expect(auditedWorklets).toBeGreaterThanOrEqual(15);

    // Evaluate clampFrameDt's compiled UI worklet string directly in global scope
    const mathTransformed = babel.transformFileSync(
      nodeRequire.resolve('../math.ts'),
      { presets: [preset] },
    );
    const match = mathTransformed?.code?.match(
      /code:\s*"(\(function clampFrameDt[^"]+)"/,
    );
    expect(match).not.toBeNull();
    const clampWorkletSrc = JSON.parse(`"${match![1]}"`) as string;
    const fn = new Function(`return ${clampWorkletSrc}`)() as (
      this: { __closure: unknown[] },
      dt: number | null,
      max?: number,
    ) => number;

    expect(fn.call({ __closure: [64] }, 250)).toBe(64);
    expect(fn.call({ __closure: [64] }, 16)).toBe(16);
    expect(fn.call({ __closure: [64] }, null)).toBe(0);
  });
});

describe('normalizeWorkletClosure', () => {
  it('makes Reanimated-3-style plain-object __closure iterable and array-comparable without adding enumerable keys', () => {
    const svA = { value: 10 };
    const svB = { value: 20 };

    const makeSnackagerWorklet = () => {
      const workletFn = (() => svA.value + svB.value) as (() => number) & {
        __closure?: Record<string, unknown>;
        __workletHash?: number;
      };
      workletFn.__closure = { svA, svB };
      workletFn.__workletHash = 12345;
      return normalizeWorkletClosure(workletFn);
    };

    const w1 = makeSnackagerWorklet();
    const w2 = makeSnackagerWorklet();
    const c1 = w1.__closure as unknown as Iterable<unknown> & {
      length: number;
      every: (cb: (val: unknown, idx: number) => boolean) => boolean;
      [idx: number]: unknown;
    };
    const c2 = w2.__closure as unknown as typeof c1;

    // 1. Satisfies Reanimated 4 `[...(fn.__closure ?? [])]` spread in useAnimatedStyle / useAnimatedReaction
    expect([...c1]).toEqual([svA, svB]);

    // 2. Satisfies Reanimated 4 `areDependenciesEqual(next.__closure, prev.__closure)` in useHandler
    expect(c1.length).toBe(2);
    expect(c1.length).toBe(c2.length);
    expect(c1.every((val, idx) => Object.is(val, c2[idx]))).toBe(true);

    // 3. Preserves plain-object prototype and exact enumerable entries for JSI cloneWorklet & Web mappers
    expect(Object.getPrototypeOf(w1.__closure)).toBe(Object.prototype);
    expect(Object.keys(w1.__closure!)).toEqual(['svA', 'svB']);
    expect(Object.entries(w1.__closure!)).toEqual([
      ['svA', svA],
      ['svB', svB],
    ]);

    // 4. Safe idempotency even after Reanimated freezes __closure in dev mode
    Object.freeze(w1.__closure);
    expect(() => normalizeWorkletClosure(w1)).not.toThrow();
  });

  it('is a zero-mutation no-op when __closure is already an Array or undefined', () => {
    const plainFn = () => 42;
    expect(normalizeWorkletClosure(plainFn)).toBe(plainFn);

    const arrClosure = [1, 2];
    const reanimated4Worklet = Object.assign(() => 42, {
      __closure: arrClosure,
    });
    normalizeWorkletClosure(reanimated4Worklet);
    expect(reanimated4Worklet.__closure).toBe(arrClosure);
    expect(Array.isArray(reanimated4Worklet.__closure)).toBe(true);
  });
});
