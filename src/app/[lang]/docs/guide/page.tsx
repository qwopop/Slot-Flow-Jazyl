import { Blocks, PageHead, Toc } from "@/components/content/DocView";
import { GUIDE } from "@/content/docs";
import { pageMeta } from "@/lib/meta";
import { pageLocale } from "@/lib/page-locale";

export async function generateMetadata({ params }: PageProps<"/[lang]/docs/guide">) {
  const { locale } = await pageLocale(params);
  return pageMeta(locale, "/docs/guide", GUIDE[locale].title, GUIDE[locale].intro);
}

export default async function Page({ params }: PageProps<"/[lang]/docs/guide">) {
  const { locale } = await pageLocale(params);
  const d = GUIDE[locale];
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
