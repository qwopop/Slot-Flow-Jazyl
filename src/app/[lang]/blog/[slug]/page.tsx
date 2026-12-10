import { notFound } from "next/navigation";
import { Blocks, PageHead } from "@/components/content/DocView";
import { ARTICLES, articleBySlug } from "@/content/blog";
import { locales } from "@/i18n/config";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export function generateStaticParams() {
  return locales.flatMap((lang) => ARTICLES.map((a) => ({ lang, slug: a.slug })));
}

export async function generateMetadata({ params }: PageProps<"/[lang]/blog/[slug]">) {
  const { locale } = await pageLocale(params);
  const a = articleBySlug((await params).slug);
  return a ? pageMeta(locale, `/blog/${a.slug}`, a.content[locale].title, a.content[locale].summary) : {};
}

export default async function Page({ params }: PageProps<"/[lang]/blog/[slug]">) {
  const { locale, t } = await pageLocale(params);
  const a = articleBySlug((await params).slug);
  if (!a) notFound();
  const c = a.content[locale];
  return (
    <article className="container-x py-12">
      <PageHead eyebrow={`${t.pages.blog.title} · ${a.date}`} title={c.title} intro={c.summary} />
      <Blocks blocks={c.blocks} />
    </article>
  );
}
