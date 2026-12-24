import Link from "next/link";
import type { ReactNode } from "react";

/** What the sheet is made as: a ledger, a manifest, a shelf, a folded leaflet, a card or a flag locker. */
export type SheetKind = "ledger" | "manifest" | "shelf" | "leaflet" | "card" | "signals";

const TITLE_ID = "sheet-title";

type SheetProps = {
  kind: SheetKind;
  title: string;
  /** Grey lines under the title. */
  lines?: ReactNode[];
  /** A line above the title. */
  over?: ReactNode;
  /** Where Close leads, when it isn't the front page. */
  back?: { href: string; text: string };
  /** Stays in view above the scrolling part. */
  tools?: ReactNode;
  children: ReactNode;
};

/** A page of the site, laid beside the picture. */
export function Sheet({ kind, title, lines = [], over, back, tools, children }: SheetProps) {
  return (
    <section className={`sheet ${kind}`}>
      <header className="sheet-head">
        <div>
          {over && <p className="over">{over}</p>}
          <h1 id={TITLE_ID}>{title}</h1>
          {lines.map((line, i) => (
            <p key={i} className="sub">
              {line}
            </p>
          ))}
        </div>
        <Link className="close" href={back?.href ?? "/"}>
          {back?.text ?? "Close"}
        </Link>
      </header>
      {tools}
      {/* Focus lands here when the sheet opens, so that Space and the arrow keys scroll it. */}
      <div className="sheet-body" role="group" aria-labelledby={TITLE_ID} tabIndex={-1}>
        {children}
      </div>
    </section>
  );
}
