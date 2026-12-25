import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { site } from "@/lib/site";

export const CARD_SIZE = { width: 1200, height: 630 };

const PAPER = "#f7f4ea";
const INK = "#14130f";
const SOFT = "#6b675c";
const LINE = "rgba(20,19,15,.13)";
const SERIF = "Newsreader";
const PLATE = { width: 1200, height: 364 };
const OG_DIR = join(process.cwd(), "src", "og");

const assets = Promise.all([
  readFile(join(OG_DIR, "Newsreader-36pt-Regular.ttf")),
  readFile(join(OG_DIR, "plate-dusk.jpg")),
]);

/** The card a link to one log entry or essay shows when it is shared: the plate, its date and its title. */
export async function pageCard({ title, date }: { title: string; date: string }) {
  const [serif, plate] = await assets;

  return new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: PAPER, color: INK, fontFamily: SERIF }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- drawn into a picture, where the optimiser does not run */}
        <img
          src={`data:image/jpeg;base64,${plate.toString("base64")}`}
          width={PLATE.width}
          height={PLATE.height}
          alt=""
          style={{ borderBottom: `1px solid ${LINE}` }}
        />
        <div style={{ display: "flex", flexDirection: "column", padding: "30px 64px 0" }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 28, lineHeight: 1.2 }}>
            <div>{site.name}</div>
            <div style={{ color: SOFT }}>{date}</div>
          </div>
          <div style={{ marginTop: 14, fontSize: 54, lineHeight: 1.12, letterSpacing: -0.8, maxWidth: 1072 }}>{title}</div>
        </div>
      </div>
    ),
    {
      ...CARD_SIZE,
      fonts: [{ name: SERIF, data: serif, weight: 400, style: "normal" }],
    },
  );
}
