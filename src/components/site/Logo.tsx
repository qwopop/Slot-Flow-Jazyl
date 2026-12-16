import Image from "next/image";

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-extrabold tracking-tight ${className}`}>
      {/* Decorative: the wordmark next to it names the brand. A 128 px file for a 32 px slot keeps it sharp on high-density screens. */}
      <Image src="/logo.png" alt="" width={32} height={32} unoptimized />
      <span className="max-[419px]:sr-only">SlotFlow</span>
    </span>
  );
}
