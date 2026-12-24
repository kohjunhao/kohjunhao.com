import { investments, type Investment } from "./stock";
import { counted, tally } from "./format";

type Sector = NonNullable<Investment["sector"]>;

/** All a page may show of an investment. Notes, years, links and featured flags stay private. */
export type Company = { name: string; sector: Sector };

export const companies: Company[] = investments
  .map((i) => ({ name: i.name, sector: i.sector ?? "Applications" }))
  .sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));

const categories = tally(investments.map((i) => i.category ?? "Crypto"));

/** `89 companies` */
export const companyCount = counted(companies.length, "company", "companies");

/** `89 companies: 73 in crypto and 16 in frontier tech.` */
export const portfolioSummary = `${companyCount}: ${categories.map(([name, n]) => `${n} in ${name.toLowerCase()}`).join(" and ")}.`;

/** The companies by sector, largest sector first, A to Z within each. */
export const sectors = tally(companies.map((c) => c.sector)).map(([sector]) => ({
  sector,
  companies: companies.filter((c) => c.sector === sector).map((c) => c.name),
}));
