import Link from "next/link";
import { Sheet } from "@/components/sheet";
import { entries, logKey, logMonths, logSummary } from "@/lib/log";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata({ title: "Log", description: logSummary, path: "/log" });

export default function LogPage() {
  return (
    <Sheet kind="ledger" title="Log" lines={[logSummary, logKey]}>
      {logMonths.map((month) => (
        <section key={month.key}>
          <h2 className="month">{month.name}</h2>
          <ul className="rows">
            {month.rows.map((row) => (
              <li key={row.slug}>
                <Link className="row" href={`/log/${row.slug}`} data-vessel={entries.indexOf(row)} prefetch={false}>
                  <span className="when">{row.when}</span>
                  <span>{row.title}</span>
                  {row.status && <span className={`st ${row.status.tone}`}>{row.status.label}</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
