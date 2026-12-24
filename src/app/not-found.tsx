import Link from "next/link";

export default function NotFound() {
  return (
    <main className="lost">
      <h1>There’s nothing here.</h1>
      <Link className="link" href="/">
        Back to the front page
      </Link>
    </main>
  );
}
