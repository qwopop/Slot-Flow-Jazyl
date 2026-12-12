export type ChannelType = "telegram" | "whatsapp" | "whatsapp_qr" | "instagram" | "messenger" | "viber" | "web" | "email" | "test" | "demo";
type MessageType = "text" | "voice" | "image" | "file" | "contact";

/** Common message object every channel adapter produces. */
export interface InboundMessage {
  projectId: string;
  channelId: string | null;
  channel: ChannelType;
  customerExternalId: string;
  customerName?: string;
  customerUsername?: string;
  phone?: string;
  type: MessageType;
  content: string;
  mediaRef?: string;
  mediaMime?: string;
  mediaName?: string;
  externalMessageId?: string;
  timestamp: Date;
}

export interface ChannelRow {
  id: string;
  project_id: string;
  type: ChannelType;
  credentials_enc: string | null;
  external_name: string | null;
  external_id: string | null;
  webhook_secret: string | null;
  status: string;
}

export interface ChannelAdapter {
  sendText(channel: ChannelRow, chatId: string, text: string): Promise<string | undefined>;
  sendTyping(channel: ChannelRow, chatId: string): Promise<void>;
  downloadMedia(channel: ChannelRow, mediaRef: string): Promise<{ buf: Buffer; filename: string }>;
}
