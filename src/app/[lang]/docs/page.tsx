import { Blocks, PageHead, Toc } from "@/components/content/DocView";
import { DOCS } from "@/content/docs";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/docs">) {
  const { locale } = await pageLocale(params);
  return pageMeta(locale, "/docs", DOCS[locale].title, DOCS[locale].intro);
}

export default async function Page({ params }: PageProps<"/[lang]/docs">) {
  const { locale } = await pageLocale(params);
  const d = DOCS[locale];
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
