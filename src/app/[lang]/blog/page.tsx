import Link from "next/link";
import { PageHead } from "@/components/content/DocView";
import { ARTICLES } from "@/content/blog";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/blog">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/blog", t.pages.blog.title, t.pages.blog.subtitle);
}

export default async function Page({ params }: PageProps<"/[lang]/blog">) {
  const { locale, t } = await pageLocale(params);
  return (
    <div className="container-x py-12">
      <PageHead title={t.pages.blog.title} intro={t.pages.blog.subtitle} />
      <div className="grid max-w-4xl gap-4 md:grid-cols-2">
        {ARTICLES.map((a) => (
          <article key={a.slug} className="card p-5">
            <time className="text-xs text-muted" dateTime={a.date}>{a.date}</time>
            <h2 className="mt-1 text-lg font-bold">{a.content[locale].title}</h2>
            <p className="mt-2 text-sm text-muted">{a.content[locale].summary}</p>
            <Link href={`/${locale}/blog/${a.slug}`} className="mt-3 inline-block text-sm font-semibold text-brand">{t.pages.blog.read} →</Link>
          </article>
        ))}
      </div>
    </div>
  );
}
