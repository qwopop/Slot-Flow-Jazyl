import Link from "next/link";
import { PageHead } from "@/components/content/DocView";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/about">) {
  const { locale, t } = await pageLocale(params);
  return pageMeta(locale, "/about", t.pages.about.title);
}

export default async function Page({ params }: PageProps<"/[lang]/about">) {
  const { locale, t } = await pageLocale(params);
  return (
    <div className="container-x py-12">
      <PageHead title={t.pages.about.title} />
      <div className="prose-sf max-w-3xl">{t.pages.about.text.map((p) => <p key={p}>{p}</p>)}</div>
      <Link href={`/${locale}/create`} className="btn-primary mt-6">{t.common.createBot}</Link>
    </div>
  );
}
