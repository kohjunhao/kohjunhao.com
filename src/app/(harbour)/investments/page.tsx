import { Sheet } from "@/components/sheet";
import { pageMetadata } from "@/lib/metadata";
import { portfolioSummary, sectors } from "@/lib/portfolio";

export const metadata = pageMetadata({ title: "Portfolio", description: portfolioSummary, path: "/investments" });

const windowOrder = sectors.flatMap((s) => s.companies);

export default function InvestmentsPage() {
  return (
    <Sheet
      kind="manifest"
      title="Portfolio"
      lines={[portfolioSummary, "Each lit window on the waterfront is one of them."]}
    >
      {sectors.map(({ sector, companies: names }) => (
        <section key={sector}>
          <h2 className="sector">
            {sector} <span>{names.length}</span>
          </h2>
          <ul className="names">
            {names.map((name) => (
              <li key={name} data-pane={windowOrder.indexOf(name)}>
                {name}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Sheet>
  );
}
