import type { Block } from "@/content/docs";

export function PageHead({ title, intro, eyebrow }: { title: string; intro?: string; eyebrow?: string }) {
  return (
    <header className="mb-10 max-w-3xl">
      {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
      <h1 className="h2">{title}</h1>
      {intro && <p className="mt-4 text-lg text-muted">{intro}</p>}
    </header>
  );
}

export function Blocks({ blocks }: { blocks: Block[] }) {
  return (
    <div className="prose-sf max-w-3xl">
      {blocks.map((b, i) => (
        <section key={b.id || i} id={b.id} className="scroll-mt-24">
          <h2>{b.h}</h2>
          {b.p?.map((x) => <p key={x}>{x}</p>)}
          {b.list && <ul>{b.list.map((x) => <li key={x}>{x}</li>)}</ul>}
          {b.code && <pre><code>{b.code}</code></pre>}
        </section>
      ))}
    </div>
  );
}

export function Toc({ blocks }: { blocks: Block[] }) {
  const items = blocks.filter((b) => b.id);
  if (!items.length) return null;
  return (
    <nav aria-label="contents" className="card sticky top-24 hidden h-fit p-4 text-sm lg:block">
      <ul className="space-y-2">
        {items.map((b) => <li key={b.id}><a href={`#${b.id}`} className="text-muted hover:text-ink">{b.h}</a></li>)}
      </ul>
    </nav>
  );
}
