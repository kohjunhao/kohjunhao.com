import { rainOver, type Gauges } from "@/lib/weather";

const GAUGES = "https://api-open.data.gov.sg/v2/real-time/api/rainfall";
const PATIENCE_MS = 4000;

// The gauges report every five minutes. Asking from here keeps visitors' addresses out of it.
export const revalidate = 300;

/** Whether it rains in Singapore now. When the gauges can't be read, nobody claims to know. */
export async function GET() {
  try {
    const answer = await fetch(GAUGES, { signal: AbortSignal.timeout(PATIENCE_MS) });
    if (!answer.ok) {
      return Response.json({ rain: null });
    }
    return Response.json({ rain: rainOver((await answer.json()) as Gauges) });
  } catch {
    return Response.json({ rain: null });
  }
}
