const RED = "#b8442c";
const BLUE = "#35597f";
const YELLOW = "#d9a13b";
const BLACK = "#211c17";
const WHITE = "#fbf7ea";

// Letters of the International Code of Signals, on a 30 by 24 field.
const FLAGS: Record<string, [fill: string, path: string][]> = {
  G: [
    [YELLOW, "M0 0h30v24h-30z"],
    [BLUE, "M5 0h5v24h-5zM15 0h5v24h-5zM25 0h5v24h-5z"],
  ],
  L: [
    [YELLOW, "M0 0h30v24h-30z"],
    [BLACK, "M15 0h15v12h-15zM0 12h15v12h-15z"],
  ],
  P: [
    [BLUE, "M0 0h30v24h-30z"],
    [WHITE, "M9 7h12v10h-12z"],
  ],
  T: [
    [RED, "M0 0h10v24h-10z"],
    [WHITE, "M10 0h10v24h-10z"],
    [BLUE, "M20 0h10v24h-10z"],
  ],
  X: [
    [WHITE, "M0 0h30v24h-30z"],
    [BLUE, "M12 0h6v24h-6zM0 9.5h30v5h-30z"],
  ],
};

/** The signal flag for the first letter of a name. */
export function SignalFlag({ name }: { name: string }) {
  const shapes = FLAGS[name[0].toUpperCase()];
  if (!shapes) {
    return null;
  }
  return (
    <svg className="flag" viewBox="0 0 30 24" aria-hidden="true">
      {shapes.map(([fill, d]) => (
        <path key={d} fill={fill} d={d} />
      ))}
    </svg>
  );
}
