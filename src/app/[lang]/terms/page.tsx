import { Blocks, PageHead, Toc } from "@/components/content/DocView";
import { TERMS } from "@/content/legal";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/terms">) {
  const { locale } = await pageLocale(params);
  return pageMeta(locale, "/terms", TERMS[locale].title, TERMS[locale].intro);
}

export default async function Page({ params }: PageProps<"/[lang]/terms">) {
  const { locale } = await pageLocale(params);
  const d = TERMS[locale];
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
