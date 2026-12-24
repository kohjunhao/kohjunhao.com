/** What the National Environment Agency's rain gauges answer, as far as it is read here. */
export type Gauges = {
  data?: {
    stations?: { id: string; location: { latitude: number; longitude: number } }[];
    readings?: { timestamp: string; data: { stationId: string; value: number }[] }[];
  };
};

/** The harbour and the town behind it, in degrees. */
const TOWN = { south: 1.26, north: 1.33, west: 103.8, east: 103.89 };
const HEAVY_MM = 4;
const LIGHTEST = 0.35;

/** How hard it rains on the town, from 0 to 1, read off its wettest gauge over five minutes. */
export function rainOver(gauges: Gauges): number {
  const near = new Set(
    (gauges.data?.stations ?? [])
      .filter(({ location: { latitude, longitude } }) => {
        const inTown = latitude > TOWN.south && latitude < TOWN.north;
        return inTown && longitude > TOWN.west && longitude < TOWN.east;
      })
      .map((s) => s.id),
  );
  const values = (gauges.data?.readings?.[0]?.data ?? []).filter((r) => near.has(r.stationId)).map((r) => r.value);
  const wettest = Math.max(0, ...values);
  return wettest > 0 ? Math.min(1, LIGHTEST + (wettest / HEAVY_MM) * (1 - LIGHTEST)) : 0;
}
