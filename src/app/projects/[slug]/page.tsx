import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { site } from "@/lib/site";
import { log } from "@/content/log";
import { slugify } from "@/lib/format";
import { pageMetadata } from "@/lib/metadata";
import { getProject, projects } from "@/lib/stock";

type Params = { slug: string };

const entryFor = (slug: string) => log.find((e) => e.href === `/projects/${slug}`);

export async function generateStaticParams() {
  return projects.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata(props: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await props.params;
  const project = getProject(slug);
  if (!project) {
    return {};
  }
  const entry = entryFor(slug);
  return pageMetadata({
    title: project.name,
    description: entry?.deck ?? project.name,
    path: `/projects/${slug}`,
    card: entry && `/cards/log/${slugify(entry.title)}`,
  });
}

export default async function ProjectPage(props: { params: Promise<Params> }) {
  const { slug } = await props.params;
  const project = getProject(slug);
  if (!project) {
    notFound();
  }

  return (
    <div className="embed">
      <header>
        <Link className="name" href="/">
          {site.name}
        </Link>
        <h1>{project.name}</h1>
        <Link className="link" href="/log">
          Log
        </Link>
      </header>
      <iframe src={project.embed} title={project.name} />
    </div>
  );
}
