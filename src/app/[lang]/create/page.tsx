import { notFound } from "next/navigation";
import { CreateWizard } from "@/components/create/CreateWizard";
import { isLocale } from "@/i18n/config";
import { getDict } from "@/i18n";
import { pageMeta } from "@/lib/meta";

export async function generateMetadata({ params }: PageProps<"/[lang]/create">) {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const t = getDict(lang);
  return pageMeta(lang, "/create", t.create.title, t.create.subtitle);
}

export default async function CreatePage({ params, searchParams }: PageProps<"/[lang]/create">) {
  const { lang } = await params;
  const { business } = await searchParams;
  if (!isLocale(lang)) notFound();
  const t = getDict(lang);
  return (
    <div className="container-x py-12">
      <h1 className="h2 max-w-3xl">{t.create.title}</h1>
      <p className="mb-8 mt-2 max-w-3xl text-muted">{t.create.subtitle}</p>
      <CreateWizard locale={lang} t={t} seed={typeof business === "string" ? business.slice(0, 200) : undefined} />
    </div>
  );
}
