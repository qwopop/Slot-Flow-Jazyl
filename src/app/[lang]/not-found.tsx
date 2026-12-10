import Link from "next/link";
import { locales } from "@/i18n/config";
import { getDict } from "@/i18n";

/** Rendered inside the locale layout; shows all three languages because not-found gets no params. */
export default function NotFound() {
  return (
    <div className="container-x py-24 text-center">
      <p className="text-6xl font-bold text-brand">404</p>
      {locales.map((l) => {
        const n = getDict(l).pages.notFound;
        return (
          <div key={l} lang={l} className="mt-6">
            <h1 className="text-xl font-bold">{n.title}</h1>
            <p className="text-muted">{n.text} <Link href={`/${l}`} className="text-brand underline">{n.home}</Link></p>
          </div>
        );
      })}
    </div>
  );
}
