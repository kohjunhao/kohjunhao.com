/**
 * The sky behind the 1828 plate at any minute of a Singapore day: its colour and where the sun or
 * moon sits. scripts/build-plate.mjs draws the share card's dusk with it.
 */
export function plateModel() {
  type Rgb = [r: number, g: number, b: number];

  const NIGHT: Rgb = [38, 49, 88];
  const DAWN: Rgb = [232, 198, 187];
  const DAY: Rgb = [247, 244, 234];
  const DUSK: Rgb = [241, 196, 150];
  const KEYS: [hour: number, sky: Rgb][] = [
    [0, NIGHT],
    [5.6, NIGHT],
    [6.5, DAWN],
    [7.6, DAY],
    [17.2, DAY],
    [18.5, DUSK],
    [19.35, NIGHT],
    [24, NIGHT],
  ];

  const SUNRISE = 6.85;
  const SUNSET = 19.05;
  const MINUTES_PER_HOUR = 60;

  const MIN_ORB_RADIUS = 16;
  const ORB_RADIUS_PER_WIDTH = 0.026;
  type Body = "sun" | "moon";
  const ORB_SCALE: Record<Body, number> = { sun: 1.15, moon: 0.9 };

  function skyAt(minute: number): Rgb {
    const h = minute / MINUTES_PER_HOUR;
    for (let i = 1; i < KEYS.length; i++) {
      if (h > KEYS[i][0]) {
        continue;
      }
      const [a, from] = KEYS[i - 1];
      const [b, to] = KEYS[i];
      const k = (h - a) / (b - a || 1);
      return [0, 1, 2].map((j) => Math.round(from[j] + (to[j] - from[j]) * k)) as Rgb;
    }
    return KEYS[0][1];
  }

  /**
   * Where the sun or moon sits, as fractions of the plate's width and height. `arc` runs from 0
   * when it rises to 1 when it sets.
   */
  function orbAt(minute: number) {
    const h = minute / MINUTES_PER_HOUR;
    const isDay = h >= SUNRISE && h <= SUNSET;
    const arc = isDay ? (h - SUNRISE) / (SUNSET - SUNRISE) : ((h - SUNSET + 24) % 24) / (24 - SUNSET + SUNRISE);
    return {
      body: (isDay ? "sun" : "moon") as Body,
      arc,
      x: 0.05 + 0.9 * arc,
      y: 0.6 - 0.5 * Math.sin(Math.PI * arc),
    };
  }

  /** Yellow overhead, orange near the horizon. */
  function sunColor(arc: number) {
    const low = Math.pow(1 - Math.sin(Math.PI * arc), 2);
    return `rgb(240,${Math.round(178 - low * 70)},${Math.round(64 - low * 10)})`;
  }

  /** The disc's radius in pixels on a plate this wide. */
  function orbRadius(plateWidth: number, body: Body) {
    return Math.max(MIN_ORB_RADIUS, plateWidth * ORB_RADIUS_PER_WIDTH) * ORB_SCALE[body];
  }

  return {
    skyAt,
    orbAt,
    orbRadius,
    sunColor,
  };
}
