/**
 * A CSV file that opens correctly in Excel, Google Sheets and Numbers (#232):
 * - UTF-8 with a byte-order mark, so Excel reads Cyrillic and Kazakh letters instead of mojibake;
 * - CRLF line ends, and every cell that holds a comma, a quote or a line break is quoted, with quotes doubled (RFC 4180);
 * - formula injection neutralised: a cell that starts with =, +, -, @, a tab or a carriage return gets a leading
 *   apostrophe, so a customer's message such as "=HYPERLINK(...)" stays text. Phone numbers ("+7 ...") get it too:
 *   the Excel export keeps them clean, this file errs on the safe side.
 */
const FORMULA_START = /^[=+\-@\t\r]/;

export function csvCell(value: string): string {
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function buildCsv(headers: string[], rows: string[][]): string {
  return "﻿" + [headers, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
