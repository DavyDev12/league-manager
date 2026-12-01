export type UserRole = 'superadmin' | 'admin_liga';
export type UserStatus = 'active' | 'suspended';

export interface User {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface League {
  id: number;
  name: string;
  short_name: string | null;
  logo_url: string | null;
  description: string | null;
  city: string | null;
  state: string | null;
  country: string;
  contact_person: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  responsible_user_id: number | null;
  status: 'active' | 'suspended' | 'archived';
  created_at: string;
  updated_at: string;
}

export interface Sport {
  id: number;
  name: string;
  slug: string;
  rules_config: string | null;
  created_at: string;
}

export interface Team {
  id: number;
  league_id: number;
  name: string;
  short_name: string | null;
  logo_url: string | null;
  city: string | null;
  founded_year: number | null;
  status: 'active' | 'inactive' | 'suspended';
  created_at: string;
  updated_at: string;
}

export type AthleteStatus = 'ativo' | 'lesionado' | 'suspenso' | 'transferencia' | 'aposentado';

export interface Athlete {
  id: number;
  team_id: number;
  full_name: string;
  nickname: string | null;
  position: string;
  jersey_number: number | null;
  preferred_foot: 'direito' | 'esquerdo' | 'ambos' | null;
  date_of_birth: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  status: AthleteStatus;
  created_at: string;
  updated_at: string;
}

export interface Staff {
  id: number;
  team_id: number;
  full_name: string;
  role: string;
  category: 'dirigente' | 'comissao_tecnica';
  start_date: string | null;
  end_date: string | null;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
}

export type CompetitionFormat = 'pontos_corridos' | 'mata_mata' | 'hibrido';
export type CompetitionStatus = 'planejamento' | 'inscricoes_abertas' | 'em_andamento' | 'pausada' | 'finalizada' | 'cancelada';

export interface Competition {
  id: number;
  league_id: number;
  name: string;
  season: string;
  format: CompetitionFormat;
  status: CompetitionStatus;
  regulations: string | null;
  points_win: number;
  points_draw: number;
  points_loss: number;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditLog {
  id: number;
  user_id: number;
  action: string;
  entity_type: string;
  entity_id: number | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
}

export interface JwtPayload {
  userId: number;
  email: string;
  role: UserRole;
  name: string;
}