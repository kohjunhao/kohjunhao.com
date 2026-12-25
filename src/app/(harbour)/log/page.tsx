import { LogList } from "@/components/log-list";
import { Sheet } from "@/components/sheet";
import { FEED_PATH } from "@/lib/feed";
import { logKey, logKinds, logMonths, logSummary } from "@/lib/log";
import { pageMetadata } from "@/lib/metadata";

export const metadata = pageMetadata({ title: "Log", description: logSummary, path: "/log" });

export default function LogPage() {
  return (
    <Sheet kind="ledger" title="Log" lines={[logKey]}>
      <LogList months={logMonths} kinds={logKinds} />
      <p className="follow">
        <a className="link" href={FEED_PATH}>
          Follow the log and essays in a feed reader
        </a>
      </p>
    </Sheet>
  );
}
