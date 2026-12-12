import { queueAirtableSync } from "./airtable";
import { queueAmoSync } from "./amocrm";
import { queueBitrixSync } from "./bitrix24";
import { queueSheetSync } from "./google-sheets";

/** Call after a lead is created or changed: every connected integration (Google Sheets, amoCRM, ...) picks it up. */
export async function leadChanged(projectId: string, leadId: string) {
  await Promise.all([queueSheetSync(projectId, leadId), queueAmoSync(projectId, leadId), queueBitrixSync(projectId, leadId), queueAirtableSync(projectId, leadId)]);
}
