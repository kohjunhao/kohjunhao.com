import Link from "next/link";
import { pageMetadata } from "@/lib/metadata";
import { SHELF_ORDER, shelves, type ShelfId } from "@/lib/shelf";
import { Sheet } from "./sheet";
import { ShelfView } from "./shelf-view";

export const shelfMetadata = (id: ShelfId) =>
  pageMetadata({ title: shelves[id].name, description: shelves[id].summary, path: `/${id}` });

export function ShelfPage({ id }: { id: ShelfId }) {
  const shelf = shelves[id];
  const tabs = (
    <nav className="tabs" aria-label="Shelf">
      {SHELF_ORDER.map((s) => (
        <Link key={s} href={`/${s}`} aria-current={s === id ? "page" : undefined}>
          {shelves[s].name}
        </Link>
      ))}
    </nav>
  );
  return (
    <Sheet kind="shelf" title={shelf.name} lines={[shelf.summary]} tools={tabs}>
      <ShelfView shelf={shelf} />
    </Sheet>
  );
}
