import { companyCount } from "./portfolio";
import { site } from "./site";

/** A run of text, or a link inside it. */
export type Inline = string | { text: string; href: string };

/** The sentence at the head of the page, also used as the site's description and on the share card. */
export const lead: Inline[] = [
  "Analyst at Ouroboros Capital. Building ",
  { text: "FullMarks", href: site.links.fullmarks },
  " and ",
  { text: "Groundcrew Robotics", href: site.links.groundcrew },
  ". Angel in ",
  { text: companyCount, href: "/investments" },
  ".",
];

export const leadText = lead.map((part) => (typeof part === "string" ? part : part.text)).join("");
