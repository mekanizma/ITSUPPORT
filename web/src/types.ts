export type UserRole = 'admin' | 'technician';

export type TicketStatus =
  | 'yeni'
  | 'islemde'
  | 'beklemede'
  | 'cozuldu'
  | 'sorun_devam';

export type TicketLocation =
  | 'AS'
  | 'CR'
  | 'KONFERANS'
  | 'LAB'
  | 'CATALKOY'
  | 'SERINLI'
  | 'LIMAN'
  | 'SUNRAYS'
  | 'ALTINKAYA'
  | 'DIS_HEKIMLIGI'
  | 'OGRENCI_ISLERI'
  | 'GENEL_MUHASEBE'
  | 'OGRENCI_MUHASEBESI'
  | 'INTERNATIONAL_OFFICE'
  | 'DANISMA'
  | 'GENEL_SEKRETERLIK'
  | 'REKTORLUK'
  | 'DIGER';

export interface User {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive?: boolean;
  waPhone?: string | null;
  waUsername?: string | null;
}

export interface UserGroupMember {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
}

export interface UserGroup {
  id: string;
  name: string;
  description: string | null;
  createdAt?: string;
  memberCount: number;
  members: UserGroupMember[];
}

export interface Ticket {
  id: string;
  ticket_number: string;
  summary: string;
  original_text: string;
  sender_name: string;
  source_group_name: string | null;
  status: TicketStatus;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_group_id?: string | null;
  assignee_group_name?: string | null;
  attachment_status: 'hazir' | 'indirilemedi' | 'yok';
  attachment_filename: string | null;
  opened_at: string;
  resolved_at: string | null;
  wait_seconds: number;
  location?: TicketLocation;
  location_detail?: string | null;
  source_type?: 'whatsapp' | 'manual';
  work_done?: string | null;
  events?: TicketEvent[];
}

export interface TicketEvent {
  id: string;
  event_type: string;
  from_status: TicketStatus | null;
  to_status: TicketStatus | null;
  note: string | null;
  actor_name: string | null;
  created_at: string;
}

export type TaskStatus = 'open' | 'done';
export type TaskPriority = 'low' | 'normal' | 'high';

export interface Task {
  id: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  createdById: string;
  createdByName: string;
  assigneeId: string;
  assigneeName: string;
  completedById?: string | null;
  completedByName?: string | null;
  dueAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsappSettings {
  connection_status: string;
  connected_phone: string | null;
  source_group_id: string | null;
  source_group_name: string | null;
  team_group_enabled: boolean;
  team_group_id: string | null;
  team_group_name: string | null;
  last_disconnect_at: string | null;
  last_connected_at: string | null;
  catchup_unverified: boolean;
  last_notification_error: string | null;
  last_status_reason?: string | null;
}

export const STATUS_LABELS: Record<TicketStatus, string> = {
  yeni: 'Yeni',
  islemde: 'İşlemde',
  beklemede: 'Beklemede',
  cozuldu: 'Çözüldü',
  sorun_devam: 'Sorun Devam Ediyor',
};

export const LOCATION_LABELS: Record<TicketLocation, string> = {
  AS: 'AS Blok',
  CR: 'CR Blok',
  KONFERANS: 'Konferans',
  LAB: 'Lab',
  CATALKOY: 'Çatalköy Yerleşkesi',
  SERINLI: 'Serinli Yerleşkesi',
  LIMAN: 'Liman Yerleşkesi',
  SUNRAYS: 'Sunrays Yerleşkesi',
  ALTINKAYA: 'Altınkaya Yerleşkesi',
  DIS_HEKIMLIGI: 'Diş Hekimliği Fakültesi',
  OGRENCI_ISLERI: 'Öğrenci İşleri',
  GENEL_MUHASEBE: 'Genel Muhasebe',
  OGRENCI_MUHASEBESI: 'Öğrenci Muhasebesi',
  INTERNATIONAL_OFFICE: 'Uluslararası Ofis',
  DANISMA: 'Danışma',
  GENEL_SEKRETERLIK: 'Genel Sekreterlik',
  REKTORLUK: 'Rektörlük',
  DIGER: 'Diğer',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Yönetici',
  technician: 'Teknisyen',
};
