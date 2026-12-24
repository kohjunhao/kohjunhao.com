import { Sheet } from "@/components/sheet";
import { SignalFlag } from "@/components/signal-flag";
import { pageMetadata } from "@/lib/metadata";
import { site } from "@/lib/site";

const CONTACT = [
  { label: "Telegram", href: site.links.telegram },
  { label: "X", href: site.links.twitter },
  { label: "GitHub", href: site.links.github },
  { label: "LinkedIn", href: site.links.linkedin },
  { label: "Paragraph", href: site.links.paragraph },
];

const summary = `Find ${site.name} on ${CONTACT.map((c) => c.label).join(", ")}.`;

export const metadata = pageMetadata({ title: "Contact", description: summary, path: "/contact" });

export default function ContactPage() {
  return (
    <Sheet kind="signals" title="Contact" lines={[`Based in ${site.location}. Message me on any of these.`]}>
      <ul className="hoist">
        {CONTACT.map((c) => (
          <li key={c.label}>
            <a href={c.href} rel="me">
              <SignalFlag name={c.label} />
              <span>{c.label}</span>
              <small>{c.href.replace(/^https:\/\//, "")}</small>
            </a>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
