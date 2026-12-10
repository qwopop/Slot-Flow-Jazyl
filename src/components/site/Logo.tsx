export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-extrabold tracking-tight ${className}`}>
      <svg width="28" height="28" viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="16" fill="#0e7c66" />
        <path d="M18 22c0-3.3 2.7-6 6-6h16c3.3 0 6 2.7 6 6v12c0 3.3-2.7 6-6 6H30l-8 7v-7h2c-3.3 0-6-2.7-6-6z" fill="#fff" />
        <circle cx="26" cy="28" r="2.6" fill="#0e7c66" />
        <circle cx="32" cy="28" r="2.6" fill="#0e7c66" />
        <circle cx="38" cy="28" r="2.6" fill="#0e7c66" />
      </svg>
      <span>SlotFlow</span>
    </span>
  );
}
