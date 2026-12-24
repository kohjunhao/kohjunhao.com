// Keeps the picture moving on weak graphics chips by drawing fewer pixels.

const RATIOS = [2, 1.5, 1.2, 1];
const SLOW_MS = 24;
const SAMPLE_FRAMES = 45;
// A phone in low power mode is held to 30 frames a second whatever it draws, so a step down that
// gains less than this is undone.
const WORTHWHILE_GAIN = 0.1;

/** Feed it each frame's length. It answers with a new pixel ratio when one should be used. */
export function governor(devicePixelRatio: number) {
  const ladder = [Math.min(devicePixelRatio, RATIOS[0]), ...RATIOS.filter((r) => r < devicePixelRatio && r < RATIOS[0])];
  let step = 0;
  let settled = false;
  let frames = 0;
  let total = 0;
  let before: number | null = null;

  return {
    ratio: () => ladder[step],
    frame(ms: number): number | null {
      if (settled) {
        return null;
      }
      frames++;
      total += ms;
      if (frames < SAMPLE_FRAMES) {
        return null;
      }
      const mean = total / frames;
      frames = 0;
      total = 0;

      if (before !== null && mean > before * (1 - WORTHWHILE_GAIN)) {
        settled = true;
        step--;
        return ladder[step];
      }
      if (mean <= SLOW_MS || step === ladder.length - 1) {
        before = null;
        settled = step === ladder.length - 1;
        return null;
      }
      before = mean;
      step++;
      return ladder[step];
    },
  };
}
