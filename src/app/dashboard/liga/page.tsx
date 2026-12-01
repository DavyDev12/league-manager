export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export default async function LigaDashboardPage() {
  const user = await getCurrentUser();
  if (!user || user.role !== 'admin_liga') {
    redirect('/dashboard');
  }

  await initDatabase();

  // Get league managed by this admin
  const leagueResult = await dbExec(
    'SELECT * FROM leagues WHERE responsible_user_id = ? LIMIT 1',
    [user.id]
  );
  const league = leagueResult.rows[0] as Record<string, unknown> | undefined;

  if (!league) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-white">Dashboard Liga</h1>
        <div className="card text-center py-12">
          <p className="text-gray-400 text-lg">Nenhuma liga vinculada à sua conta.</p>
          <p className="text-gray-500 mt-2">Entre em contato com o superadministrador.</p>
        </div>
      </div>
    );
  }

  const leagueId = league.id as number;

  const [teamsResult, athletesResult, competitionsResult, staffResult] = await Promise.all([
    dbExec('SELECT COUNT(*) as count FROM teams WHERE league_id = ?', [leagueId]),
    dbExec('SELECT COUNT(*) as count FROM athletes a JOIN teams t ON a.team_id = t.id WHERE t.league_id = ?', [leagueId]),
    dbExec('SELECT COUNT(*) as count FROM competitions WHERE league_id = ?', [leagueId]),
    dbExec('SELECT COUNT(*) as count FROM staff s JOIN teams t ON s.team_id = t.id WHERE t.league_id = ?', [leagueId]),
  ]);

  const stats = {
    teams: Number((teamsResult.rows[0] as Record<string, unknown>)?.count ?? 0),
    athletes: Number((athletesResult.rows[0] as Record<string, unknown>)?.count ?? 0),
    competitions: Number((competitionsResult.rows[0] as Record<string, unknown>)?.count ?? 0),
    staff: Number((staffResult.rows[0] as Record<string, unknown>)?.count ?? 0),
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">{league.name as string}</h1>
        <p className="text-gray-400">Dashboard da Liga</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Equipes" value={stats.teams} icon="🛡️" />
        <StatCard label="Atletas" value={stats.athletes} icon="🏃" />
        <StatCard label="Competições" value={stats.competitions} icon="🏟️" />
        <StatCard label="Staff" value={stats.staff} icon="👔" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card">
          <h2 className="text-lg font-semibold text-white mb-4">Informações da Liga</h2>
          <div className="space-y-3 text-sm">
            <InfoRow label="Nome Curto" value={(league.short_name as string) || '-'} />
            <InfoRow label="Cidade/UF" value={[league.city, league.state].filter(Boolean).join('/') || '-'} />
            <InfoRow label="Contato" value={(league.contact_email as string) || '-'} />
            <InfoRow label="Status" value={league.status === 'active' ? 'Ativa' : String(league.status)} />
          </div>
        </div>

        <div className="card">
          <h2 className="text-lg font-semibold text-white mb-4">Ações Rápidas</h2>
          <div className="grid grid-cols-2 gap-3">
            <a href="/dashboard/liga/teams" className="btn-secondary text-center text-sm">Gerenciar Equipes</a>
            <a href="/dashboard/liga/athletes" className="btn-secondary text-center text-sm">Gerenciar Atletas</a>
            <a href="/dashboard/liga/competitions" className="btn-secondary text-center text-sm">Ver Competições</a>
            <a href="/dashboard/liga/reports" className="btn-secondary text-center text-sm">Relatórios</a>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon }: { label: string; value: number; icon: string }) {
  return (
    <div className="card flex items-center gap-4">
      <div className="w-12 h-12 rounded-lg bg-navy-800 flex items-center justify-center text-2xl">
        {icon}
      </div>
      <div>
        <p className="text-gray-400 text-sm">{label}</p>
        <p className="text-2xl font-bold text-white">{value}</p>
      </div>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between py-2 border-b border-navy-800 last:border-0">
      <span className="text-gray-500">{label}</span>
      <span className="text-gray-300">{value}</span>
    </div>
  );
}