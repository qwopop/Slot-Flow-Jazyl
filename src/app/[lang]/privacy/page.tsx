import { Blocks, PageHead, Toc } from "@/components/content/DocView";
import { PRIVACY } from "@/content/legal";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/privacy">) {
  const { locale } = await pageLocale(params);
  return pageMeta(locale, "/privacy", PRIVACY[locale].title, PRIVACY[locale].intro);
}

export default async function Page({ params }: PageProps<"/[lang]/privacy">) {
  const { locale } = await pageLocale(params);
  const d = PRIVACY[locale];
  return (
    <div className="container-x py-12">
      <PageHead title={d.title} intro={d.intro} />
      <div className="grid gap-10 lg:grid-cols-[1fr_240px]">
        <Blocks blocks={d.blocks} />
        <Toc blocks={d.blocks} />
      </div>
    </div>
  );
}
