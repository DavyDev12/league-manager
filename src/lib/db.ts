import Database from 'better-sqlite3';
import path from 'path';
import bcrypt from 'bcryptjs';

const dbPath = path.join(process.cwd(), 'data', 'league.db');

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    const fs = require('fs');
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initDatabase(db);
  }
  return db;
}

function initDatabase(db: Database.Database) {
  db.exec(`
    -- Usuários do sistema (superadmin, admin_liga)
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('superadmin', 'admin_liga')),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
      last_login_at DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Ligas esportivas
    CREATE TABLE IF NOT EXISTS leagues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      short_name TEXT,
      logo_url TEXT,
      description TEXT,
      city TEXT,
      state TEXT,
      country TEXT DEFAULT 'Brasil',
      contact_person TEXT,
      contact_phone TEXT,
      contact_email TEXT,
      responsible_user_id INTEGER,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended', 'archived')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (responsible_user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    -- Vínculo N:N entre usuários e ligas com permissões granulares
    CREATE TABLE IF NOT EXISTS league_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      league_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'operator', 'collaborator')),
      permissions TEXT DEFAULT '{}' ,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE,
      UNIQUE(user_id, league_id)
    );

    -- Modalidades esportivas globais
    CREATE TABLE IF NOT EXISTS sports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      icon TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Configurações de regras por modalidade (JSON flexível)
    CREATE TABLE IF NOT EXISTS sport_configs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sport_id INTEGER NOT NULL,
      config_key TEXT NOT NULL,
      config_value TEXT NOT NULL,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (sport_id) REFERENCES sports(id) ON DELETE CASCADE,
      UNIQUE(sport_id, config_key)
    );

    -- Associação liga-modalidade
    CREATE TABLE IF NOT EXISTS league_sports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      league_id INTEGER NOT NULL,
      sport_id INTEGER NOT NULL,
      custom_config TEXT DEFAULT '{}',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE,
      FOREIGN KEY (sport_id) REFERENCES sports(id) ON DELETE CASCADE,
      UNIQUE(league_id, sport_id)
    );

    -- Equipes
    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      short_name TEXT,
      shield_url TEXT,
      league_id INTEGER NOT NULL,
      city TEXT,
      neighborhood TEXT,
      founded_year INTEGER,
      president_name TEXT,
      responsible_name TEXT,
      phone TEXT,
      email TEXT,
      colors TEXT,
      notes TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended', 'archived')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE
    );

    -- Atletas
    CREATE TABLE IF NOT EXISTS athletes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sport_name TEXT,
      photo_url TEXT,
      birth_date DATE,
      document TEXT,
      origin_city TEXT,
      phone TEXT,
      team_id INTEGER,
      league_id INTEGER NOT NULL,
      jersey_number INTEGER,
      position TEXT,
      dominant_foot TEXT CHECK(dominant_foot IN ('left', 'right', 'both', NULL)),
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'injured', 'suspended', 'free_agent', 'retired')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE
    );

    -- Histórico esportivo do atleta (preserva dados mesmo após transferência)
    CREATE TABLE IF NOT EXISTS athlete_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      team_id INTEGER,
      league_id INTEGER NOT NULL,
      competition_id INTEGER,
      season TEXT,
      start_date DATE NOT NULL,
      end_date DATE,
      jersey_number INTEGER,
      position TEXT,
      appearances INTEGER DEFAULT 0,
      goals INTEGER DEFAULT 0,
      assists INTEGER DEFAULT 0,
      yellow_cards INTEGER DEFAULT 0,
      red_cards INTEGER DEFAULT 0,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE CASCADE,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE SET NULL
    );

    -- Dirigentes e comissão técnica
    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      team_id INTEGER NOT NULL,
      league_id INTEGER NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('dirigente', 'comissao_tecnica')),
      role TEXT NOT NULL,
      start_date DATE,
      end_date DATE,
      phone TEXT,
      email TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE
    );

    -- Temporadas
    CREATE TABLE IF NOT EXISTS seasons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      league_id INTEGER NOT NULL,
      start_date DATE,
      end_date DATE,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'archived')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE,
      UNIQUE(name, league_id)
    );

    -- Competições
    CREATE TABLE IF NOT EXISTS competitions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      league_id INTEGER NOT NULL,
      sport_id INTEGER,
      season_id INTEGER,
      category TEXT,
      age_range TEXT,
      regulations TEXT,
      logo_url TEXT,
      format_type TEXT NOT NULL DEFAULT 'round_robin' CHECK(format_type IN ('round_robin', 'groups_knockout', 'knockout', 'double_knockout', 'friendly')),
      max_teams INTEGER,
      points_win INTEGER DEFAULT 3,
      points_draw INTEGER DEFAULT 1,
      points_loss INTEGER DEFAULT 0,
      tiebreakers TEXT DEFAULT '["points","wins","goal_difference","goals_for"]',
      status TEXT DEFAULT 'planning' CHECK(status IN ('planning', 'registrations_open', 'registrations_closed', 'ongoing', 'finished', 'cancelled')),
      start_date DATE,
      end_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE,
      FOREIGN KEY (sport_id) REFERENCES sports(id) ON DELETE SET NULL,
      FOREIGN KEY (season_id) REFERENCES seasons(id) ON DELETE SET NULL
    );

    -- Grupos de competição
    CREATE TABLE IF NOT EXISTS competition_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competition_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phase TEXT NOT NULL DEFAULT 'group',
      sort_order INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE
    );

    -- Inscrições de equipes em competições
    CREATE TABLE IF NOT EXISTS team_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL,
      competition_id INTEGER NOT NULL,
      group_id INTEGER,
      registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      approved_by INTEGER,
      approved_at DATETIME,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected', 'cancelled')),
      notes TEXT,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      FOREIGN KEY (group_id) REFERENCES competition_groups(id) ON DELETE SET NULL,
      FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
      UNIQUE(team_id, competition_id)
    );

    -- Inscrições de atletas em competições (elegibilidade)
    CREATE TABLE IF NOT EXISTS athlete_registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      team_registration_id INTEGER NOT NULL,
      competition_id INTEGER NOT NULL,
      jersey_number INTEGER,
      position TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'ineligible', 'suspended', 'removed')),
      registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE CASCADE,
      FOREIGN KEY (team_registration_id) REFERENCES team_registrations(id) ON DELETE CASCADE,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      UNIQUE(athlete_id, competition_id)
    );

    -- Partidas
    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competition_id INTEGER NOT NULL,
      group_id INTEGER,
      phase TEXT DEFAULT 'group',
      round INTEGER,
      home_team_id INTEGER NOT NULL,
      away_team_id INTEGER NOT NULL,
      match_date DATETIME NOT NULL,
      venue TEXT,
      referees TEXT,
      home_score INTEGER,
      away_score INTEGER,
      status TEXT DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'confirmed', 'in_progress', 'halftime', 'finished', 'postponed', 'cancelled', 'suspended')),
      confirmed_at DATETIME,
      confirmed_by INTEGER,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      FOREIGN KEY (group_id) REFERENCES competition_groups(id) ON DELETE SET NULL,
      FOREIGN KEY (home_team_id) REFERENCES teams(id),
      FOREIGN KEY (away_team_id) REFERENCES teams(id),
      FOREIGN KEY (confirmed_by) REFERENCES users(id) ON DELETE SET NULL
    );

    -- Eventos da partida (gols, cartões, substituições)
    CREATE TABLE IF NOT EXISTS match_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL,
      athlete_id INTEGER,
      team_id INTEGER NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('goal', 'own_goal', 'assist', 'yellow_card', 'red_card', 'second_yellow', 'substitution_in', 'substitution_out', 'penalty_missed', 'penalty_scored')),
      minute INTEGER,
      extra_minute INTEGER,
      related_athlete_id INTEGER,
      details TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE SET NULL,
      FOREIGN KEY (team_id) REFERENCES teams(id),
      FOREIGN KEY (related_athlete_id) REFERENCES athletes(id) ON DELETE SET NULL
    );

    -- Registros disciplinares
    CREATE TABLE IF NOT EXISTS disciplinary_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      competition_id INTEGER NOT NULL,
      match_id INTEGER,
      record_type TEXT NOT NULL CHECK(record_type IN ('yellow_card', 'red_card', 'warning', 'suspension', 'fine', 'other')),
      description TEXT,
      suspension_matches INTEGER DEFAULT 0,
      suspension_start_date DATE,
      suspension_end_date DATE,
      issued_by INTEGER,
      issued_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      resolved_at DATETIME,
      appeal_notes TEXT,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE CASCADE,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE SET NULL,
      FOREIGN KEY (issued_by) REFERENCES users(id) ON DELETE SET NULL
    );

    -- Regras de suspensão por competição
    CREATE TABLE IF NOT EXISTS suspension_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competition_id INTEGER NOT NULL,
      rule_type TEXT NOT NULL CHECK(rule_type IN ('yellow_card_accumulation', 'red_card_auto', 'custom')),
      threshold INTEGER NOT NULL DEFAULT 3,
      suspension_matches INTEGER NOT NULL DEFAULT 1,
      description TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE
    );

    -- Premiações
    CREATE TABLE IF NOT EXISTS awards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competition_id INTEGER NOT NULL,
      award_type TEXT NOT NULL CHECK(award_type IN ('champion', 'runner_up', 'third_place', 'top_scorer', 'best_player', 'best_goalkeeper', 'fair_play', 'custom')),
      team_id INTEGER,
      athlete_id INTEGER,
      custom_label TEXT,
      awarded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE SET NULL
    );

    -- Transferências
    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      from_team_id INTEGER,
      to_team_id INTEGER NOT NULL,
      league_id INTEGER NOT NULL,
      transfer_date DATETIME DEFAULT CURRENT_TIMESTAMP,
      approved_by INTEGER,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE CASCADE,
      FOREIGN KEY (from_team_id) REFERENCES teams(id) ON DELETE SET NULL,
      FOREIGN KEY (to_team_id) REFERENCES teams(id),
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE,
      FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
    );

    -- Notificações internas
    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      league_id INTEGER,
      type TEXT NOT NULL CHECK(type IN ('info', 'success', 'warning', 'alert')),
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      entity_type TEXT,
      entity_id INTEGER,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE
    );

    -- Logs de auditoria
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details TEXT,
      ip_address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    -- Índices
    CREATE INDEX IF NOT EXISTS idx_league_users_user ON league_users(user_id);
    CREATE INDEX IF NOT EXISTS idx_league_users_league ON league_users(league_id);
    CREATE INDEX IF NOT EXISTS idx_teams_league ON teams(league_id);
    CREATE INDEX IF NOT EXISTS idx_teams_status ON teams(status);
    CREATE INDEX IF NOT EXISTS idx_athletes_league ON athletes(league_id);
    CREATE INDEX IF NOT EXISTS idx_athletes_team ON athletes(team_id);
    CREATE INDEX IF NOT EXISTS idx_athletes_document ON athletes(document);
    CREATE INDEX IF NOT EXISTS idx_athlete_history_athlete ON athlete_history(athlete_id);
    CREATE INDEX IF NOT EXISTS idx_staff_team ON staff(team_id);
    CREATE INDEX IF NOT EXISTS idx_staff_league ON staff(league_id);
    CREATE INDEX IF NOT EXISTS idx_competitions_league ON competitions(league_id);
    CREATE INDEX IF NOT EXISTS idx_matches_competition ON matches(competition_id);
    CREATE INDEX IF NOT EXISTS idx_transfers_league ON transfers(league_id);
    CREATE INDEX IF NOT EXISTS idx_transfers_athlete ON transfers(athlete_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_user ON audit_logs(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at);
    CREATE INDEX IF NOT EXISTS idx_seasons_league ON seasons(league_id);
    CREATE INDEX IF NOT EXISTS idx_competitions_season ON competitions(season_id);
    CREATE INDEX IF NOT EXISTS idx_competitions_status ON competitions(status);
    CREATE INDEX IF NOT EXISTS idx_competition_groups_competition ON competition_groups(competition_id);
    CREATE INDEX IF NOT EXISTS idx_team_registrations_competition ON team_registrations(competition_id);
    CREATE INDEX IF NOT EXISTS idx_team_registrations_team ON team_registrations(team_id);
    CREATE INDEX IF NOT EXISTS idx_athlete_registrations_competition ON athlete_registrations(competition_id);
    CREATE INDEX IF NOT EXISTS idx_athlete_registrations_athlete ON athlete_registrations(athlete_id);
    CREATE INDEX IF NOT EXISTS idx_matches_group ON matches(group_id);
    CREATE INDEX IF NOT EXISTS idx_matches_status ON matches(status);
    CREATE INDEX IF NOT EXISTS idx_matches_date ON matches(match_date);
    CREATE INDEX IF NOT EXISTS idx_match_events_match ON match_events(match_id);
    CREATE INDEX IF NOT EXISTS idx_match_events_athlete ON match_events(athlete_id);
    CREATE INDEX IF NOT EXISTS idx_disciplinary_athlete ON disciplinary_records(athlete_id);
    CREATE INDEX IF NOT EXISTS idx_disciplinary_competition ON disciplinary_records(competition_id);
    CREATE INDEX IF NOT EXISTS idx_suspension_rules_competition ON suspension_rules(competition_id);
    CREATE INDEX IF NOT EXISTS idx_awards_competition ON awards(competition_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_read ON notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_notifications_league ON notifications(league_id);
  `);

  // Seed superadmin se não existir
  const superadminCount = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'superadmin'").get() as { count: number };
  if (superadminCount.count === 0) {
    const defaultEmail = process.env.SUPERADMIN_EMAIL || 'admin@leaguemanager.com';
    const defaultPassword = process.env.SUPERADMIN_PASSWORD || 'ChangeMe123!';
    const hash = bcrypt.hashSync(defaultPassword, 12);

    db.prepare(
      "INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, 'superadmin', 'active')"
    ).run(defaultEmail.toLowerCase(), hash, 'Super Administrador');

    console.log(`[SEED] Superadmin criado: ${defaultEmail}`);
  }

  // Seed modalidades padrão se vazio
  const sportsCount = db.prepare("SELECT COUNT(*) as count FROM sports").get() as { count: number };
  if (sportsCount.count === 0) {
    const insertSport = db.prepare("INSERT INTO sports (name) VALUES (?)");
    const defaultSports = [
      'Futebol', 'Futsal', 'Futebol Society',
      'Basquete', 'Vôlei', 'Handebol',
      'Tênis de Mesa', 'E-Sports'
    ];
    for (const sport of defaultSports) {
      insertSport.run(sport);
    }
  }
}

// ===== TYPES =====

export type UserRole = 'superadmin' | 'admin_liga';
export type UserStatus = 'active' | 'suspended';
export type LeagueUserRole = 'admin' | 'operator' | 'collaborator';
export type LeagueStatus = 'active' | 'suspended' | 'archived';
export type TeamStatus = 'active' | 'suspended' | 'archived';
export type AthleteStatus = 'active' | 'injured' | 'suspended' | 'free_agent' | 'retired';
export type StaffCategory = 'dirigente' | 'comissao_tecnica';
export type StaffStatus = 'active' | 'inactive';
export type SeasonStatus = 'active' | 'archived';
export type CompetitionFormatType = 'round_robin' | 'groups_knockout' | 'knockout' | 'double_knockout' | 'friendly';
export type CompetitionStatus = 'planning' | 'registrations_open' | 'registrations_closed' | 'ongoing' | 'finished' | 'cancelled';
export type TeamRegistrationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';
export type AthleteRegistrationStatus = 'active' | 'ineligible' | 'suspended' | 'removed';
export type MatchStatus = 'scheduled' | 'confirmed' | 'in_progress' | 'halftime' | 'finished' | 'postponed' | 'cancelled' | 'suspended';
export type MatchEventType = 'goal' | 'own_goal' | 'assist' | 'yellow_card' | 'red_card' | 'second_yellow' | 'substitution_in' | 'substitution_out' | 'penalty_missed' | 'penalty_scored';
export type DisciplinaryRecordType = 'yellow_card' | 'red_card' | 'warning' | 'suspension' | 'fine' | 'other';
export type SuspensionRuleType = 'yellow_card_accumulation' | 'red_card_auto' | 'custom';
export type AwardType = 'champion' | 'runner_up' | 'third_place' | 'top_scorer' | 'best_player' | 'best_goalkeeper' | 'fair_play' | 'custom';
export type TransferStatus = 'pending' | 'approved' | 'rejected';

export type User = {
  id: number;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  last_login_at: string | null;
  created_at: string;
  updated_at: string;
};

export type League = {
  id: number;
  name: string;
  short_name: string | null;
  logo_url: string | null;
  description: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  contact_person: string | null;
  contact_phone: string | null;
  contact_email: string | null;
  responsible_user_id: number | null;
  status: LeagueStatus;
  created_at: string;
  updated_at: string;
};

export type LeagueUser = {
  id: number;
  user_id: number;
  league_id: number;
  role: LeagueUserRole;
  permissions: string;
  created_at: string;
};

export type Sport = {
  id: number;
  name: string;
  icon: string | null;
  created_at: string;
};

export type SportConfig = {
  id: number;
  sport_id: number;
  config_key: string;
  config_value: string;
  description: string | null;
  created_at: string;
};

export type LeagueSport = {
  id: number;
  league_id: number;
  sport_id: number;
  custom_config: string;
  created_at: string;
};

export type Team = {
  id: number;
  name: string;
  short_name: string | null;
  shield_url: string | null;
  league_id: number;
  city: string | null;
  neighborhood: string | null;
  founded_year: number | null;
  president_name: string | null;
  responsible_name: string | null;
  phone: string | null;
  email: string | null;
  colors: string | null;
  notes: string | null;
  status: TeamStatus;
  created_at: string;
  updated_at: string;
};

export type Athlete = {
  id: number;
  name: string;
  sport_name: string | null;
  photo_url: string | null;
  birth_date: string | null;
  document: string | null;
  origin_city: string | null;
  phone: string | null;
  team_id: number | null;
  league_id: number;
  jersey_number: number | null;
  position: string | null;
  dominant_foot: 'left' | 'right' | 'both' | null;
  status: AthleteStatus;
  created_at: string;
  updated_at: string;
};

export type AthleteHistory = {
  id: number;
  athlete_id: number;
  team_id: number | null;
  league_id: number;
  competition_id: number | null;
  season: string | null;
  start_date: string;
  end_date: string | null;
  jersey_number: number | null;
  position: string | null;
  appearances: number;
  goals: number;
  assists: number;
  yellow_cards: number;
  red_cards: number;
  notes: string | null;
  created_at: string;
};

export type Staff = {
  id: number;
  name: string;
  team_id: number;
  league_id: number;
  category: StaffCategory;
  role: string;
  start_date: string | null;
  end_date: string | null;
  phone: string | null;
  email: string | null;
  status: StaffStatus;
  created_at: string;
  updated_at: string;
};

export type Competition = {
  id: number;
  name: string;
  league_id: number;
  sport_id: number | null;
  season: string | null;
  status: CompetitionStatus;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
};

export type Match = {
  id: number;
  competition_id: number;
  home_team_id: number;
  away_team_id: number;
  match_date: string;
  home_score: number | null;
  away_score: number | null;
  status: MatchStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Transfer = {
  id: number;
  athlete_id: number;
  from_team_id: number | null;
  to_team_id: number;
  league_id: number;
  transfer_date: string;
  approved_by: number | null;
  status: TransferStatus;
  notes: string | null;
  created_at: string;
};

export type Season = {
  id: number;
  name: string;
  league_id: number;
  start_date: string | null;
  end_date: string | null;
  status: SeasonStatus;
  created_at: string;
};

export type CompetitionGroup = {
  id: number;
  competition_id: number;
  name: string;
  phase: string;
  sort_order: number;
  created_at: string;
};

export type TeamRegistration = {
  id: number;
  team_id: number;
  competition_id: number;
  group_id: number | null;
  registered_at: string;
  approved_by: number | null;
  approved_at: string | null;
  status: TeamRegistrationStatus;
  notes: string | null;
};

export type AthleteRegistration = {
  id: number;
  athlete_id: number;
  team_registration_id: number;
  competition_id: number;
  jersey_number: number | null;
  position: string | null;
  status: AthleteRegistrationStatus;
  registered_at: string;
};

export type MatchEvent = {
  id: number;
  match_id: number;
  athlete_id: number | null;
  team_id: number;
  event_type: MatchEventType;
  minute: number | null;
  extra_minute: number | null;
  related_athlete_id: number | null;
  details: string | null;
  created_at: string;
};

export type DisciplinaryRecord = {
  id: number;
  athlete_id: number;
  competition_id: number;
  match_id: number | null;
  record_type: DisciplinaryRecordType;
  description: string | null;
  suspension_matches: number;
  suspension_start_date: string | null;
  suspension_end_date: string | null;
  issued_by: number | null;
  issued_at: string;
  resolved_at: string | null;
  appeal_notes: string | null;
};

export type SuspensionRule = {
  id: number;
  competition_id: number;
  rule_type: SuspensionRuleType;
  threshold: number;
  suspension_matches: number;
  description: string | null;
  created_at: string;
};

export type Award = {
  id: number;
  competition_id: number;
  award_type: AwardType;
  team_id: number | null;
  athlete_id: number | null;
  custom_label: string | null;
  awarded_at: string;
};

export type AuditLog = {
  id: number;
  user_id: number | null;
  action: string;
  entity_type: string;
  entity_id: number | null;
  details: string | null;
  ip_address: string | null;
  created_at: string;
};

// ===== HELPERS =====

export function userHasLeagueAccess(userId: number, leagueId: number): boolean {
  const db = getDb();
  const row = db.prepare(
    "SELECT 1 FROM league_users WHERE user_id = ? AND league_id = ?"
  ).get(userId, leagueId);
  return !!row;
}

export function getUserLeagues(userId: number): (League & { league_role: LeagueUserRole })[] {
  const db = getDb();
  return db.prepare(`
    SELECT l.*, lu.role as league_role
    FROM leagues l
    JOIN league_users lu ON lu.league_id = l.id
    WHERE lu.user_id = ?
    ORDER BY l.name
  `).all(userId) as (League & { league_role: LeagueUserRole })[];
}

export function logAudit(
  userId: number | null,
  action: string,
  entityType: string,
  entityId: number | null,
  details?: string,
  ipAddress?: string
) {
  const db = getDb();
  db.prepare(
    "INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(userId, action, entityType, entityId, details || null, ipAddress || null);
}

// Criar notificação
export function createNotification(
 userId: number,
 title: string,
 message: string,
 type: 'info' | 'success' | 'warning' | 'alert' = 'info',
 leagueId?: number | null,
 entityType?: string,
 entityId?: number | null
) {
 const db = getDb();
 db.prepare(
 "INSERT INTO notifications (user_id, league_id, type, title, message, entity_type, entity_id) VALUES (?, ?, ?, ?, ?, ?, ?)"
 ).run(userId, leagueId || null, type, title, message, entityType || null, entityId || null);
}

// Notificar todos os admins de uma liga
export function notifyLeagueAdmins(
 leagueId: number,
 title: string,
 message: string,
 type: 'info' | 'success' | 'warning' | 'alert' = 'info',
 entityType?: string,
 entityId?: number | null,
 excludeUserId?: number
) {
 const db = getDb();
 const admins = db.prepare(`
 SELECT u.id FROM users u
 JOIN league_users lu ON lu.user_id = u.id
 WHERE lu.league_id = ? AND lu.role = 'admin' AND u.status = 'active'
 `).all(leagueId) as Array<{ id: number }>;

 for (const admin of admins) {
 if (excludeUserId && admin.id === excludeUserId) continue;
 createNotification(admin.id, title, message, type, leagueId, entityType, entityId);
 }
}

// Notificar superadmins
export function notifySuperadmins(
 title: string,
 message: string,
 type: 'info' | 'success' | 'warning' | 'alert' = 'info',
 leagueId?: number | null,
 entityType?: string,
 entityId?: number | null
) {
 const db = getDb();
 const superadmins = db.prepare("SELECT id FROM users WHERE role = 'superadmin' AND status = 'active'").all() as Array<{ id: number }>;
 for (const sa of superadmins) {
 createNotification(sa.id, title, message, type, leagueId, entityType, entityId);
 }
}

// Paginação genérica
export type PaginatedResult<T> = {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export function paginate<T>(
  query: string,
  countQuery: string,
  params: unknown[],
  page: number,
  pageSize: number
): PaginatedResult<T> {
  const db = getDb();
  const offset = (page - 1) * pageSize;

  const total = (db.prepare(countQuery).get(...params) as { count: number }).count;
  const data = db.prepare(`${query} LIMIT ? OFFSET ?`).all(...params, pageSize, offset) as T[];

  return {
    data,
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}