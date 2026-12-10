import { notFound } from "next/navigation";
import { WidgetChat } from "@/components/widget/WidgetChat";
import { getDict } from "@/i18n";
import { widgetPublicConfig } from "@/server/channels/web";

export const dynamic = "force-dynamic";

export default async function WidgetPage({ params }: PageProps<"/widget/[key]">) {
  const { key } = await params;
  let config;
  try {
    config = await widgetPublicConfig(key);
  } catch {
    notFound();
  }
  return <WidgetChat widgetKey={key} initialConfig={config} strings={getDict(config.locale).widget} />;
}
