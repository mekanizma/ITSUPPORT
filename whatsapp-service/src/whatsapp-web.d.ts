declare module 'whatsapp-web.js' {
  export class Client {
    constructor(options?: unknown);
    initialize(): Promise<void>;
    destroy(): Promise<void>;
    getChats(): Promise<Chat[]>;
    sendMessage(
      chatId: string,
      content: string,
      options?: { quotedMessageId?: string },
    ): Promise<unknown>;
    getMessageById(messageId: string): Promise<Message | null>;
    getContactById?(contactId: string): Promise<unknown>;
    getContactLidAndPhone?(
      userIds: string[],
    ): Promise<Array<{ lid?: string; pn?: string }>>;
    getState(): Promise<'CONNECTED' | 'OPENING' | 'PAIRING' | 'TIMEOUT' | 'CONFLICT' | 'UNPAIRED' | 'UNLAUNCHED' | null>;
    on(event: string, handler: (...args: any[]) => void): void;
    info?: { wid?: { user?: string } };
  }

  export class LocalAuth {
    constructor(options?: { dataPath?: string; clientId?: string });
  }

  export class MessageMedia {
    static fromFilePath(path: string): MessageMedia;
  }

  export interface Chat {
    id: { _serialized: string };
    name: string;
    isGroup: boolean;
    participants?: unknown[];
  }

  export interface Message {
    id?: { _serialized: string };
    body: string;
    fromMe: boolean;
    hasMedia: boolean;
    timestamp: number;
    from: string;
    author?: string;
    getChat(): Promise<Chat>;
    getContact(): Promise<{
      pushname?: string;
      name?: string;
      number?: string;
    }>;
    downloadMedia(): Promise<{ data: string; mimetype: string; filename?: string } | undefined>;
    reply(content: string): Promise<unknown>;
  }

  const exported: {
    Client: typeof Client;
    LocalAuth: typeof LocalAuth;
    MessageMedia: typeof MessageMedia;
  };
  export default exported;
}
