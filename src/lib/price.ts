/** Prices are whole numbers in tenge. Stored as a readable string, e.g. "25 000 ₸". */
export function priceDigits(value: string): string {
  return value.replace(/\D/g, "").replace(/^0+(?=\d)/, "").slice(0, 10);
}

export function groupDigits(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/** "25000" | "25 000 ₸" | "от 25000 тг" → "25 000 ₸"; empty stays empty. */
export function formatTenge(value: string): string {
  const d = priceDigits(value);
  return d ? `${groupDigits(d)} ₸` : "";
}
