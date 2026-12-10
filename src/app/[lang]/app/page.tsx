import Link from "next/link";
import { PageHead } from "@/components/content/DocView";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/app">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/app", t.pages.app.title, t.pages.app.text);
}

export default async function Page({ params }: PageProps<"/[lang]/app">) {
  const { locale, t } = await pageLocale(params);
  return (
    <div className="container-x py-12">
      <PageHead title={t.pages.app.title} intro={t.pages.app.text} />
      <p className="card max-w-3xl p-5 text-sm">📱 {t.pages.app.tip}</p>
      <Link href={`/${locale}/my-bots`} className="btn-primary mt-6">{t.common.myBots}</Link>
    </div>
  );
}
