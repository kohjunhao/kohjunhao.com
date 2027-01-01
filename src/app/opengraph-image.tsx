import { leadText } from "@/lib/lead";
import { site } from "@/lib/site";
import { CARD_SIZE, shareCard } from "@/og/card";

export const alt = `${site.name}. ${leadText}`;
export const size = CARD_SIZE;
export const contentType = "image/png";

// The lead is longer than a title, so it's set smaller.
const LEAD = { top: 34, fontSize: 40, lineHeight: 1.13, letterSpacing: -0.6, maxWidth: 1020 };

export default function Image() {
  return shareCard({ text: leadText, set: LEAD });
}
