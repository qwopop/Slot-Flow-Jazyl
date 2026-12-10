import { PageHead } from "@/components/content/DocView";
import { UPDATES } from "@/content/updates";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/updates">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/updates", t.pages.updates.title, t.pages.updates.subtitle);
}

export default async function Page({ params }: PageProps<"/[lang]/updates">) {
  const { locale, t } = await pageLocale(params);
  return (
    <div className="container-x py-12">
      <PageHead title={t.pages.updates.title} intro={t.pages.updates.subtitle} />
      <ol className="max-w-3xl space-y-6">
        {UPDATES.map((u) => (
          <li key={u.date} className="card p-5">
            <time className="text-sm font-semibold text-brand" dateTime={u.date}>{u.date}</time>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{u.text[locale].map((x) => <li key={x}>{x}</li>)}</ul>
          </li>
        ))}
      </ol>
    </div>
  );
}
