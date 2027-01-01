import { canonicalAt } from "@/lib/metadata";
import { site } from "@/lib/site";

// Not in the root layout, where every page without its own would inherit it.
export const metadata = { alternates: canonicalAt("/") };

/** The front page is the picture itself, which the layout draws. Its heading is for screen readers and outlines. */
export default function Home() {
  return <h1 className="unseen">{site.name}</h1>;
}
