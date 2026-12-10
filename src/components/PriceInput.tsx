"use client";

import { groupDigits, formatTenge, priceDigits } from "@/lib/price";

/** Whole-number price field: only digits can be typed, the ₸ sign is added automatically. */
export function PriceInput({ value, onChange, label, placeholder }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string }) {
  const shown = groupDigits(priceDigits(value));
  return (
    <div className="relative w-32 shrink-0 sm:w-44">
      <input
        aria-label={label}
        className="input pr-9 tabular-nums"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={shown}
        onChange={(e) => onChange(formatTenge(e.target.value))}
      />
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">₸</span>
    </div>
  );
}
