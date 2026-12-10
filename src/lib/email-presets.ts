/** Mail server settings for the common providers, guessed from the address. Shared by the dashboard form and the server. */
export interface MailServers {
  imapHost: string;
  imapPort: number;
  smtpHost: string;
  smtpPort: number;
}

const PRESETS: { match: RegExp; servers: MailServers }[] = [
  { match: /@(gmail|googlemail)\.com$/i, servers: { imapHost: "imap.gmail.com", imapPort: 993, smtpHost: "smtp.gmail.com", smtpPort: 465 } },
  { match: /@(outlook|hotmail|live|msn)\.[a-z.]+$/i, servers: { imapHost: "outlook.office365.com", imapPort: 993, smtpHost: "smtp-mail.outlook.com", smtpPort: 587 } },
  { match: /@(yandex\.[a-z]+|ya\.ru)$/i, servers: { imapHost: "imap.yandex.com", imapPort: 993, smtpHost: "smtp.yandex.com", smtpPort: 465 } },
  { match: /@(mail|inbox|list|bk)\.ru$/i, servers: { imapHost: "imap.mail.ru", imapPort: 993, smtpHost: "smtp.mail.ru", smtpPort: 465 } },
  { match: /@(icloud|me|mac)\.com$/i, servers: { imapHost: "imap.mail.me.com", imapPort: 993, smtpHost: "smtp.mail.me.com", smtpPort: 587 } },
  { match: /@(yahoo|ymail)\.[a-z.]+$/i, servers: { imapHost: "imap.mail.yahoo.com", imapPort: 993, smtpHost: "smtp.mail.yahoo.com", smtpPort: 465 } },
];

export function mailPreset(address: string): MailServers | null {
  const a = address.trim();
  return PRESETS.find((p) => p.match.test(a))?.servers ?? null;
}

/** Implicit TLS ports; every other port starts in plain text and upgrades with STARTTLS. */
export function isImplicitTls(port: number): boolean {
  return port === 993 || port === 465;
}
