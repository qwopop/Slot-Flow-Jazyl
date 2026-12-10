import { PageHead } from "@/components/content/DocView";
import { StatusBoard } from "@/components/content/StatusBoard";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/status">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/status", t.pages.status.title, t.pages.status.subtitle);
}

export default async function Page({ params }: PageProps<"/[lang]/status">) {
  const { locale, t } = await pageLocale(params);
  return (
    <div className="container-x py-12">
      <PageHead title={t.pages.status.title} intro={t.pages.status.subtitle} />
      <StatusBoard t={t.pages.status} locale={locale} />
    </div>
  );
}
