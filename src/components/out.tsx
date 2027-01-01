import Link from "next/link";
import type { ReactNode } from "react";

/** A link that stays on the site when its address does, and leaves the page whole otherwise. */
export function Out({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const Tag = href.startsWith("/") ? Link : "a";
  return (
    <Tag className={className} href={href}>
      {children}
    </Tag>
  );
}
