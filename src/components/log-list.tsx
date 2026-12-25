"use client";

import Link from "next/link";
import { useState } from "react";
import type { Kind } from "@/content/log";
import type { LogMonth } from "@/lib/log";

type Filter = Kind | "all";

const ALL: Filter = "all";

// Kept for the visit, so the list is as you left it when you come back from an entry.
let lastFilter: Filter = ALL;

/** Called when an entry opens, so that the list it goes back to still holds its row. */
export function keepInList(kind: Kind) {
  if (lastFilter !== ALL && lastFilter !== kind) {
    lastFilter = ALL;
  }
}

type Props = {
  months: LogMonth[];
  kinds: { id: Kind; label: string }[];
};

/** The log by month, with a row of kinds above it that narrows the list to one of them. */
export function LogList({ months, kinds }: Props) {
  const [filter, setFilter] = useState<Filter>(lastFilter);

  function pick(next: Filter) {
    lastFilter = next;
    setFilter(next);
  }

  const shown = months
    .map((month) => ({ ...month, rows: month.rows.filter((row) => filter === ALL || row.kind === filter) }))
    .filter((month) => month.rows.length > 0);

  return (
    <>
      <div className="kinds" role="group" aria-label="Show">
        <button type="button" aria-pressed={filter === ALL} onClick={() => pick(ALL)}>
          All
        </button>
        {kinds.map((kind) => (
          <button key={kind.id} type="button" aria-pressed={filter === kind.id} onClick={() => pick(kind.id)}>
            {kind.label}
          </button>
        ))}
      </div>
      {shown.map((month) => (
        <section key={month.key}>
          <h2 className="month">{month.name}</h2>
          <ul className="rows">
            {month.rows.map((row) => (
              <li key={row.slug}>
                <Link className="row" href={`/log/${row.slug}`} data-vessel={row.index} prefetch={false}>
                  <span className="when">{row.when}</span>
                  <span>{row.title}</span>
                  {row.status && <span className={`st ${row.status.tone}`}>{row.status.label}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
