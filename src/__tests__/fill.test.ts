import { computeFillCopies, computeMaxOffset, computeTrackCount } from '../fill';

describe('computeFillCopies', () => {
  it('duplicates insufficient content to cover the viewport in duplicate mode', () => {
    // 3 short items totaling 120px in a 390px viewport -> ceil(390/120) = 4 copies (480px)
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 120,
        viewportWidth: 390,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(4);

    // Single 75px item in 300px viewport -> 4 copies
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 75,
        viewportWidth: 300,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(4);
  });

  it('returns 1 when content already fills or exceeds the viewport', () => {
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 390,
        viewportWidth: 390,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(1);

    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 800,
        viewportWidth: 390,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(1);
  });

  it('respects fillMode="none" and fillMode="auto"', () => {
    expect(
      computeFillCopies({
        fillMode: 'none',
        unitWidth: 80,
        viewportWidth: 400,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(1);

    // auto -> duplicate when autoPlay or loop is enabled
    expect(
      computeFillCopies({
        fillMode: 'auto',
        unitWidth: 80,
        viewportWidth: 400,
        autoPlay: false,
        loop: true,
      }),
    ).toBe(5);

    expect(
      computeFillCopies({
        fillMode: 'auto',
        unitWidth: 80,
        viewportWidth: 400,
        autoPlay: true,
        loop: false,
      }),
    ).toBe(5);

    // auto -> none when both autoPlay and loop are disabled
    expect(
      computeFillCopies({
        fillMode: 'auto',
        unitWidth: 80,
        viewportWidth: 400,
        autoPlay: false,
        loop: false,
      }),
    ).toBe(1);
  });

  it('returns 1 before measurements arrive or for non-finite inputs and caps pathological tiny widths', () => {
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 0,
        viewportWidth: 400,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(1);
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: Number.NaN,
        viewportWidth: 400,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(1);
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 100,
        viewportWidth: Number.POSITIVE_INFINITY,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(1);
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 100,
        viewportWidth: 0,
        autoPlay: true,
        loop: true,
      }),
    ).toBe(1);

    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(
      computeFillCopies({
        fillMode: 'duplicate',
        unitWidth: 1,
        viewportWidth: 1000,
        autoPlay: true,
        loop: true,
        maxCopies: 20,
      }),
    ).toBe(20);
    warnSpy.mockRestore();
  });
});

describe('computeTrackCount', () => {
  it('keeps loop coverage independent of fillMode across arbitrary viewport/cycle ratios', () => {
    // Standard filled cycle (cycleWidth >= viewportWidth) -> 2 tracks
    expect(
      computeTrackCount({ loop: true, cycleWidth: 480, viewportWidth: 390 }),
    ).toBe(2);

    // Unfilled cycle (fillMode="none", cycleWidth < viewportWidth) still covers [offset, offset + V)
    for (const viewportWidth of [200, 375, 414, 768, 1024]) {
      for (const cycleWidth of [37, 80, 120, 375, 500, 1200]) {
        const tracks = computeTrackCount({ loop: true, cycleWidth, viewportWidth });
        expect(tracks * cycleWidth).toBeGreaterThanOrEqual(cycleWidth + viewportWidth);
      }
    }
  });

  it('returns 1 when loop is false or dimensions are unmeasured', () => {
    expect(
      computeTrackCount({ loop: false, cycleWidth: 480, viewportWidth: 390 }),
    ).toBe(1);
    expect(
      computeTrackCount({ loop: true, cycleWidth: 0, viewportWidth: 390 }),
    ).toBe(1);
    expect(
      computeTrackCount({ loop: true, cycleWidth: 480, viewportWidth: 0 }),
    ).toBe(1);
  });
});

describe('computeMaxOffset', () => {
  it('aligns bounded scrolling flush with the final item edge', () => {
    // 4 items * (100px + 12px gap) = 448px cycleWidth; visual width = 436px; viewport = 300px -> maxOffset = 136px
    expect(computeMaxOffset(448, 300, 12)).toBe(136);
    expect(computeMaxOffset(400, 300, 0)).toBe(100);
    expect(computeMaxOffset(250, 300, 12)).toBe(0);
    expect(computeMaxOffset(0, 300, 12)).toBe(0);
    expect(computeMaxOffset(Number.NaN, 300, 12)).toBe(0);
    expect(computeMaxOffset(448, 300, Number.NaN)).toBe(148);
  });
});
