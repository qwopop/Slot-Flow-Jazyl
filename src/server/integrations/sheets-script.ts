import type { Locale } from "@/i18n/config";

/** Sheet tab name and column headers, in the language of the bot's owner. */
export const SHEET_TEXT: Record<Locale, { sheet: string; headers: string[] }> = {
  en: { sheet: "SlotFlow leads", headers: ["ID", "Date", "Name", "Phone", "Request", "Status", "Channel", "Details"] },
  ru: { sheet: "Заявки SlotFlow", headers: ["ID", "Дата", "Имя", "Телефон", "Запрос", "Статус", "Канал", "Детали"] },
  kk: { sheet: "SlotFlow өтінімдері", headers: ["ID", "Күні", "Аты", "Телефон", "Сұраныс", "Күйі", "Арна", "Мәліметтер"] },
};

/**
 * The Google Apps Script the owner pastes into their spreadsheet (Extensions → Apps Script) and deploys as a web app.
 * It answers only calls that carry the shared secret, creates the header row, and adds or updates one row per lead (matched by the ID in column A).
 * Every cell is written as plain text, so phone numbers keep their "+" and customer text can never run as a formula.
 */
export function sheetsScript(secret: string, locale: Locale): string {
  const t = SHEET_TEXT[locale] ?? SHEET_TEXT.en;
  return `// SlotFlow -> Google Sheets. Paste this into Extensions > Apps Script, then Deploy > New deployment > Web app.
const SECRET = ${JSON.stringify(secret)};
const SHEET_NAME = ${JSON.stringify(t.sheet)};
const HEADERS = ${JSON.stringify(t.headers)};

function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    if (body.secret !== SECRET) return reply({ ok: false, error: "bad_secret" });
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      const book = SpreadsheetApp.getActiveSpreadsheet();
      const sheet = book.getSheetByName(SHEET_NAME) || book.insertSheet(SHEET_NAME);
      if (sheet.getLastRow() === 0) {
        sheet.getRange(1, 1, 1, HEADERS.length).setNumberFormat("@").setValues([HEADERS]).setFontWeight("bold");
        sheet.setFrozenRows(1);
      }
      if (body.action !== "upsert") return reply({ ok: true });
      const row = body.row.map(String);
      const last = sheet.getLastRow();
      const ids = last > 1 ? sheet.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
      const at = ids.indexOf(row[0]);
      const target = at >= 0 ? at + 2 : last + 1;
      sheet.getRange(target, 1, 1, row.length).setNumberFormat("@").setValues([row]);
      return reply({ ok: true, updated: at >= 0 });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
`;
}
