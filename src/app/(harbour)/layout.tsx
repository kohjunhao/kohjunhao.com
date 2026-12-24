import Link from "next/link";
import { FRONT_SCRIPT } from "@/components/front";
import { LivingPlate } from "@/components/living-plate";
import { lead } from "@/lib/lead";
import { vesselEntries } from "@/lib/log";
import { places } from "@/lib/places";
import { sectors } from "@/lib/portfolio";
import { roomContents } from "@/lib/room";
import { site } from "@/lib/site";

function Lead() {
  return (
    <p className="lead">
      {lead.map((part, i) => {
        if (typeof part === "string") {
          return part;
        }
        return part.href.startsWith("/") ? (
          <Link key={i} href={part.href}>
            {part.text}
          </Link>
        ) : (
          <a key={i} href={part.href}>
            {part.text}
          </a>
        );
      })}
    </p>
  );
}

export default function HarbourLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: FRONT_SCRIPT }} />
      <LivingPlate
        name={site.name}
        lead={<Lead />}
        places={places}
        vessels={vesselEntries}
        godowns={sectors}
        room={roomContents}
      >
        {children}
      </LivingPlate>
    </>
  );
}
