import { site } from "@/lib/site";

/** The front page is the picture itself, which the layout draws. Its heading is for screen readers and outlines. */
export default function Home() {
  return <h1 className="unseen">{site.name}</h1>;
}
