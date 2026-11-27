export type UserRole = 'admin' | 'technician';

export type TicketStatus =
  | 'yeni'
  | 'islemde'
  | 'beklemede'
  | 'cozuldu'
  | 'sorun_devam';

export type WaConnectionStatus =
  | 'bagli_degil'
  | 'qr_bekleniyor'
  | 'baglaniyor'
  | 'baglandi'
  | 'baglanti_koptu';

export type AttachmentStatus = 'hazir' | 'indirilemedi' | 'yok';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

export interface IncomingWaMessage {
  waMessageId: string;
  chatId: string;
  chatName?: string;
  senderName: string;
  senderWaId?: string;
  body: string;
  caption?: string;
  timestamp: number;
  hasMedia?: boolean;
  attachment?: {
    filename: string;
    mime: string;
    path: string;
    status: AttachmentStatus;
  };
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}
