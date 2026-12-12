import Image from "next/image";

/**
 * Loading indicator: the brand logo turning like a coin (CSS only, see `.sf-coin`). The label stays in the DOM for screen readers
 * and shows under the logo unless `compact` puts it beside it. Without a label the whole thing is hidden from assistive tech.
 */
export function LoadingLogo({ label, size = 56, compact = false, className = "" }: { label?: string; size?: number; compact?: boolean; className?: string }) {
  return (
    <div role={label ? "status" : undefined} aria-hidden={label ? undefined : true} className={`flex items-center justify-center gap-3 text-sm text-muted ${compact ? "flex-row" : "flex-col"} ${className}`}>
      <span className="sf-coin" style={{ width: size, height: size }}>
        <Image src="/logo.png" alt="" width={size} height={size} unoptimized priority />
      </span>
      {label && <span>{label}</span>}
    </div>
  );
}
