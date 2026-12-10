import Link from "next/link";
import { PageHead } from "@/components/content/DocView";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/learn">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/learn", t.pages.learn.title, t.pages.learn.subtitle);
}

export default async function Page({ params }: PageProps<"/[lang]/learn">) {
  const { locale, t } = await pageLocale(params);
  const l = t.pages.learn;
  return (
    <div className="container-x py-12">
      <PageHead title={l.title} intro={l.subtitle} />
      <section className="card max-w-3xl p-6">
        <h2 className="text-xl font-bold">{l.course}</h2>
        <ol className="mt-4 space-y-2">{l.courseLessons.map((x) => <li key={x} className="rounded-lg bg-slate-50 p-3 text-sm">{x}</li>)}</ol>
        <Link href={`/${locale}/docs/guide`} className="btn-primary mt-6">{l.guide}</Link>
      </section>
      <div className="mt-6 grid max-w-3xl gap-3 sm:grid-cols-3">
        <Link href={`/${locale}/docs/guide`} className="card p-4 font-semibold hover:border-brand">{l.guide}</Link>
        <Link href={`/${locale}/docs`} className="card p-4 font-semibold hover:border-brand">{l.docs}</Link>
        <Link href={`/${locale}/blog`} className="card p-4 font-semibold hover:border-brand">{l.blog}</Link>
      </div>
    </div>
  );
}
