import { createClient, type Client } from '@libsql/client';
import bcrypt from 'bcryptjs';
import type { User, UserRole, AuditLog } from './types';

let db: Client | null = null;

export function getDb(): Client {
  if (!db) {
    const url = process.env.DATABASE_URL;
    const token = process.env.TURSO_AUTH_TOKEN;

    if (!url) {
      throw new Error('DATABASE_URL environment variable is required');
    }
    if (!token) {
      throw new Error('TURSO_AUTH_TOKEN environment variable is required');
    }

    db = createClient({
      url,
      authToken: token,
    });
  }
  return db;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function dbExec(
  sql: string,
  args: any[] = []
): Promise<{ rows: Record<string, unknown>[]; lastInsertRowid?: bigint; changes?: number }> {
  const client = getDb();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await client.execute({ sql, args: args as any });
  return {
    rows: result.rows.map((row) => row as Record<string, unknown>),
    lastInsertRowid: result.lastInsertRowid,
    changes: result.rowsAffected,
  };
}

let initialized = false;

export async function initDatabase(): Promise<void> {
  if (initialized) return;

  const client = getDb();

  await client.executeMultiple(`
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

    CREATE TABLE IF NOT EXISTS sports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      rules_config TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      league_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      short_name TEXT,
      logo_url TEXT,
      city TEXT,
      founded_year INTEGER,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive', 'suspended')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS athletes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      nickname TEXT,
      position TEXT NOT NULL,
      jersey_number INTEGER,
      preferred_foot TEXT CHECK(preferred_foot IN ('direito', 'esquerdo', 'ambos')),
      date_of_birth DATE,
      height_cm INTEGER,
      weight_kg REAL,
      status TEXT NOT NULL DEFAULT 'ativo' CHECK(status IN ('ativo', 'lesionado', 'suspenso', 'transferencia', 'aposentado')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      team_id INTEGER NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('dirigente', 'comissao_tecnica')),
      start_date DATE,
      end_date DATE,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'inactive')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS competitions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      league_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      season TEXT NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('pontos_corridos', 'mata_mata', 'hibrido')),
      status TEXT NOT NULL DEFAULT 'planejamento' CHECK(status IN ('planejamento', 'inscricoes_abertas', 'em_andamento', 'pausada', 'finalizada', 'cancelada')),
      regulations TEXT,
      points_win INTEGER DEFAULT 3,
      points_draw INTEGER DEFAULT 1,
      points_loss INTEGER DEFAULT 0,
      start_date DATE,
      end_date DATE,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (league_id) REFERENCES leagues(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS competition_teams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competition_id INTEGER NOT NULL,
      team_id INTEGER NOT NULL,
      group_name TEXT,
      status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente', 'aprovada', 'rejeitada')),
      registered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
      UNIQUE(competition_id, team_id)
    );

    CREATE TABLE IF NOT EXISTS matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competition_id INTEGER NOT NULL,
      home_team_id INTEGER NOT NULL,
      away_team_id INTEGER NOT NULL,
      match_date DATETIME,
      venue TEXT,
      round INTEGER,
      group_name TEXT,
      stage TEXT DEFAULT 'group',
      home_score INTEGER,
      away_score INTEGER,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'in_progress', 'finished', 'cancelled', 'postponed')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      FOREIGN KEY (home_team_id) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (away_team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS match_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      match_id INTEGER NOT NULL,
      athlete_id INTEGER,
      team_id INTEGER NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('goal', 'assist', 'yellow_card', 'red_card', 'substitution_in', 'substitution_out', 'own_goal', 'penalty_goal', 'penalty_miss')),
      minute INTEGER,
      details TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE SET NULL,
      FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      athlete_id INTEGER NOT NULL,
      from_team_id INTEGER NOT NULL,
      to_team_id INTEGER NOT NULL,
      transfer_date DATE NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('definitiva', 'emprestimo', 'livre')),
      fee REAL,
      status TEXT NOT NULL DEFAULT 'pendente' CHECK(status IN ('pendente', 'aprovada', 'rejeitada')),
      approved_by INTEGER,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (athlete_id) REFERENCES athletes(id) ON DELETE CASCADE,
      FOREIGN KEY (from_team_id) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (to_team_id) REFERENCES teams(id) ON DELETE CASCADE,
      FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS awards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      competition_id INTEGER NOT NULL,
      award_type TEXT NOT NULL CHECK(award_type IN ('campeao', 'vice_campeao', 'terceiro_lugar', 'artilheiro', 'melhor_goleiro', 'melhor_defensor', 'fair_play', 'revelacao')),
      recipient_team_id INTEGER,
      recipient_athlete_id INTEGER,
      value REAL,
      description TEXT,
      awarded_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (competition_id) REFERENCES competitions(id) ON DELETE CASCADE,
      FOREIGN KEY (recipient_team_id) REFERENCES teams(id) ON DELETE SET NULL,
      FOREIGN KEY (recipient_athlete_id) REFERENCES athletes(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      details TEXT,
      ip_address TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'info' CHECK(type IN ('info', 'success', 'warning', 'error')),
      read INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS system_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Seed superadmin se tabela users estiver vazia
  const usersResult = await client.execute({ sql: 'SELECT COUNT(*) as count FROM users', args: [] });
  const userCount = Number((usersResult.rows[0] as Record<string, unknown>)?.count ?? 0);

  if (userCount === 0) {
    const superadminEmail = process.env.SUPERADMIN_EMAIL;
    const superadminPassword = process.env.SUPERADMIN_PASSWORD;

    if (!superadminEmail || !superadminPassword) {
      console.warn('SUPERADMIN_EMAIL e SUPERADMIN_PASSWORD não configurados. Seed ignorado.');
    } else {
      const hash = bcrypt.hashSync(superadminPassword, 12);
      await client.execute({
        sql: "INSERT INTO users (email, password_hash, name, role, status) VALUES (?, ?, ?, 'superadmin', 'active')",
        args: [superadminEmail.toLowerCase().trim(), hash, 'Super Administrador'],
      });
      console.log(`Superadmin criado: ${superadminEmail}`);
    }
  }

  initialized = true;
}

export async function logAudit(
  userId: number,
  action: string,
  entityType: string,
  entityId: number | null,
  details: string | null,
  ipAddress: string | null = null
): Promise<void> {
  await dbExec(
    'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
    [userId, action, entityType, entityId, details, ipAddress]
  );
}

export async function getUserById(id: number): Promise<User | null> {
  const result = await dbExec('SELECT * FROM users WHERE id = ?', [id]);
  const row = result.rows[0];
  return row ? (row as unknown as User) : null;
}

export async function getUserByEmail(email: string): Promise<User | null> {
  const result = await dbExec('SELECT * FROM users WHERE email = ?', [email.toLowerCase().trim()]);
  const row = result.rows[0];
  return row ? (row as unknown as User) : null;
}

export async function listUsers(role?: UserRole): Promise<User[]> {
  if (role) {
    const result = await dbExec('SELECT * FROM users WHERE role = ? ORDER BY name', [role]);
    return result.rows as unknown as User[];
  }
  const result = await dbExec('SELECT * FROM users ORDER BY name', []);
  return result.rows as unknown as User[];
}

export async function getAuditLogs(limit: number = 50, offset: number = 0): Promise<AuditLog[]> {
  const result = await dbExec(
    'SELECT al.*, u.name as user_name, u.email as user_email FROM audit_logs al JOIN users u ON al.user_id = u.id ORDER BY al.created_at DESC LIMIT ? OFFSET ?',
    [limit, offset]
  );
  return result.rows as unknown as AuditLog[];
}