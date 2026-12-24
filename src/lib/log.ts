import { log, type LogEntry, type Status } from "@/content/log";
import { guessSize, type VesselEntry } from "@/harbour/roads";
import { dayMonth, dayRange, hostName, monthKey, monthName, slugify, yearOf } from "./format";

/** Failed endings show in red; the rest in grey. An entry with no status shipped and shows none. */
export type Tone = "failed" | "quiet";

const TONES: Record<Status, Tone> = {
  Merged: "quiet",
  Missed: "failed",
  Stopped: "failed",
  "Failed again": "failed",
  "Never shipped": "failed",
  "Since beaten": "failed",
};

export type LogRow = {
  slug: string;
  when: string;
  /** With the year, for the entry's own page. */
  date: string;
  title: string;
  deck: string;
  link: { href: string; text: string } | null;
  image: string | null;
  status: { label: Status; tone: Tone } | null;
};

export type LogMonth = { key: string; name: string; rows: LogRow[] };

function linkText(href: string) {
  if (!href.startsWith("/")) {
    return hostName(href);
  }
  return href === "/investments" ? "Portfolio" : "Open it";
}

function toRow(e: LogEntry): LogRow {
  const when = e.until ? dayRange(e.date, e.until) : dayMonth(e.date);
  return {
    slug: slugify(e.title),
    when,
    date: `${when} ${yearOf(e.until ?? e.date)}`,
    title: e.title,
    deck: e.deck,
    link: e.href ? { href: e.href, text: linkText(e.href) } : null,
    image: e.image ? `/log/${e.image}.jpg` : null,
    status: e.status ? { label: e.status, tone: TONES[e.status] } : null,
  };
}

/** Newest first. */
export const entries: LogRow[] = log.map(toRow);

const WRECKED: Status[] = ["Missed", "Stopped", "Failed again", "Never shipped"];

/** The same entries as the picture needs them. */
export const vesselEntries: VesselEntry[] = log.map((e, i) => ({
  slug: entries[i].slug,
  title: e.title,
  when: entries[i].date,
  status: e.status ?? null,
  failed: entries[i].status?.tone === "failed",
  wrecked: e.status !== undefined && WRECKED.includes(e.status),
  kind: e.kind,
  size: e.size ?? guessSize(e),
}));

/** Newest month first, entries in log order within it. */
export const logMonths: LogMonth[] = log.reduce<LogMonth[]>((months, e, i) => {
  const key = monthKey(e.date);
  const current = months.at(-1);
  if (current?.key === key) {
    current.rows.push(entries[i]);
    return months;
  }
  return [...months, { key, name: monthName(e.date), rows: [entries[i]] }];
}, []);

const oldest = log[log.length - 1];

/** What the log holds, for search results and link previews. */
export const logSummary = `What I've been working on since ${monthName(oldest.date)} ${yearOf(oldest.date)}.`;

/** How to read the picture beside the list. */
export const logKey = "Every ship out there is one of these. The sunk ones didn't work out.";
