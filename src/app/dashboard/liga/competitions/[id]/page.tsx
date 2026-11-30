'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '../../../layout';
import { StatusBadge, Modal, EmptyState, showToast, ToastContainer, FormField, ConfirmDialog } from '@/components/ui';

type Competition = {
  id: number; name: string; league_id: number; sport_id: number | null; season_id: number | null;
  category: string | null; age_range: string | null; format_type: string; max_teams: number | null;
  points_win: number; points_draw: number; points_loss: number; tiebreakers: string;
  regulations: string | null; logo_url: string | null; status: string;
  start_date: string | null; end_date: string | null; created_at: string; updated_at: string;
  league_name: string; season_name: string | null; sport_name: string | null;
};

type TeamReg = {
  id: number; team_id: number; competition_id: number; group_id: number | null;
  registered_at: string; approved_by: number | null; approved_at: string | null;
  status: string; notes: string | null; team_name: string; shield_url: string | null; group_name: string | null;
};

type StandingRow = {
  position: number; team_id: number; team_name: string; shield_url: string | null;
  group_id: number | null; group_name: string | null;
  played: number; wins: number; draws: number; losses: number;
  goals_for: number; goals_against: number; goal_difference: number; points: number; win_percentage: number;
};

type Match = {
  id: number; competition_id: number; group_id: number | null; phase: string; round: number | null;
  home_team_id: number; away_team_id: number; match_date: string; venue: string | null;
  referees: string | null; home_score: number | null; away_score: number | null;
  status: string; confirmed_at: string | null; notes: string | null;
  home_team_name: string; away_team_name: string; group_name: string | null;
};

type StatTopScorer = { athlete_id: number; athlete_name: string; photo_url: string | null; team_name: string; goals: number };
type Award = { id: number; award_type: string; team_id: number | null; athlete_id: number | null; custom_label: string | null; team_name: string | null; athlete_name: string | null; awarded_at: string };

const TABS = [
  { key: 'overview', label: 'Visão Geral' },
  { key: 'teams', label: 'Equipes' },
  { key: 'standings', label: 'Classificação' },
  { key: 'matches', label: 'Jogos' },
  { key: 'stats', label: 'Estatísticas' },
  { key: 'awards', label: 'Premiações' },
] as const;

type TabKey = typeof TABS[number]['key'];

export default function CompetitionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { token } = useAuth();
  const competitionId = Number(params.id);

  const [tab, setTab] = useState<TabKey>('overview');
  const [competition, setCompetition] = useState<Competition | null>(null);
  const [loading, setLoading] = useState(true);

  // Teams tab state
  const [teams, setTeams] = useState<TeamReg[]>([]);
  const [regModalOpen, setRegModalOpen] = useState(false);
  const [regTeamId, setRegTeamId] = useState('');
  const [availableTeams, setAvailableTeams] = useState<Array<{ id: number; name: string }>>([]);
  const [savingReg, setSavingReg] = useState(false);

  // Standings tab state
  const [standings, setStandings] = useState<StandingRow[]>([]);
  const [groupsStandings, setGroupsStandings] = useState<Record<string, StandingRow[]>>({});

  // Matches tab state
  const [matches, setMatches] = useState<Match[]>([]);
  const [fixtureModalOpen, setFixtureModalOpen] = useState(false);
  const [fixtureDate, setFixtureDate] = useState('');
  const [fixtureInterval, setFixtureInterval] = useState('7');
  const [generatingFixtures, setGeneratingFixtures] = useState(false);
  const [confirmDeleteFixtures, setConfirmDeleteFixtures] = useState(false);
  const [deletingFixtures, setDeletingFixtures] = useState(false);

  // Stats tab state
  const [topScorers, setTopScorers] = useState<StatTopScorer[]>([]);
  const [statsOverview, setStatsOverview] = useState<{ totalMatches: number; totalGoals: number; avgGoalsPerMatch: number; totalTeams: number } | null>(null);

  // Awards tab state
  const [awards, setAwards] = useState<Award[]>([]);
  const [awardModalOpen, setAwardModalOpen] = useState(false);
  const [awardForm, setAwardForm] = useState({ award_type: 'champion', team_id: '', athlete_id: '', custom_label: '' });
  const [savingAward, setSavingAward] = useState(false);

  useEffect(() => {
    async function load() {
      if (!token || !competitionId) return;
      try {
        const res = await fetch(`/api/competitions/${competitionId}`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) {
          const data = await res.json();
          setCompetition(data.competition);
        } else {
          showToast('Competição não encontrada', 'error');
          router.push('/dashboard/liga/competitions');
        }
      } catch { showToast('Erro ao carregar competição', 'error'); }
      setLoading(false);
    }
    load();
  }, [token, competitionId, router]);

  // Load tab-specific data
  useEffect(() => {
    if (!token || !competitionId) return;
    const headers = { Authorization: `Bearer ${token}` };

    if (tab === 'teams') {
      fetch(`/api/competitions/${competitionId}/registrations`, { headers })
        .then(r => r.json())
        .then(d => setTeams(d.teams || []))
        .catch(() => {});
      // Load available teams for registration
      fetch(`/api/teams?league_id=${competition?.league_id}&pageSize=100&status=active`, { headers })
        .then(r => r.json())
        .then(d => setAvailableTeams((d.data || []).filter((t: { id: number }) => !teams.some(tr => tr.team_id === t.id))))
        .catch(() => {});
    }

    if (tab === 'standings') {
      fetch(`/api/competitions/${competitionId}/standings`, { headers })
        .then(r => r.json())
        .then(d => { setStandings(d.standings || []); setGroupsStandings(d.groups || {}); })
        .catch(() => {});
    }

    if (tab === 'matches') {
      fetch(`/api/matches?competition_id=${competitionId}&pageSize=100`, { headers })
        .then(r => r.json())
        .then(d => setMatches(d.data || []))
        .catch(() => {});
    }

    if (tab === 'stats') {
      fetch(`/api/competitions/${competitionId}/stats`, { headers })
        .then(r => r.json())
        .then(d => { setTopScorers(d.topScorers || []); setStatsOverview(d.overview || null); })
        .catch(() => {});
    }

    if (tab === 'awards') {
      fetch(`/api/competitions/${competitionId}/awards`, { headers })
        .then(r => r.json())
        .then(d => setAwards(d.awards || []))
        .catch(() => {});
    }
  }, [tab, token, competitionId, competition?.league_id, teams]);

  async function handleRegisterTeam(e: React.FormEvent) {
    e.preventDefault();
    if (!regTeamId) { showToast('Selecione uma equipe', 'error'); return; }
    setSavingReg(true);
    try {
      const res = await fetch(`/api/competitions/${competitionId}/registrations`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'team', team_id: Number(regTeamId) }),
      });
      const data = await res.json();
      if (!res.ok) { showToast(data.error || 'Erro ao inscrever', 'error'); return; }
      showToast('Equipe inscrita!');
      setRegModalOpen(false);
      setRegTeamId('');
      // Refresh teams
      const refreshRes = await fetch(`/api/competitions/${competitionId}/registrations`, { headers: { Authorization: `Bearer ${token}` } });
      if (refreshRes.ok) { const d = await refreshRes.json(); setTeams(d.teams || []); }
    } catch { showToast('Erro de conexão', 'error'); }
    setSavingReg(false);
  }

  async function approveTeam(regId: number, status: 'approved' | 'rejected') {
    try {
      const res = await fetch(`/api/competitions/${competitionId}/registrations`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ registration_id: regId, status }),
      });
      if (res.ok) {
        showToast(status === 'approved' ? 'Inscrição aprovada!' : 'Inscrição rejeitada.');
        const refreshRes = await fetch(`/api/competitions/${competitionId}/registrations`, { headers: { Authorization: `Bearer ${token}` } });
        if (refreshRes.ok) { const d = await refreshRes.json(); setTeams(d.teams || []); }
      } else {
        const d = await res.json();
        showToast(d.error || 'Erro', 'error');
      }
    } catch { showToast('Erro de conexão', 'error'); }
  }

  async function generateFixtures(e: React.FormEvent) {
    e.preventDefault();
    if (!fixtureDate) { showToast('Data inicial é obrigatória', 'error'); return; }
    setGeneratingFixtures(true);
    try {
      const res = await fetch(`/api/competitions/${competitionId}/fixtures`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ start_date: fixtureDate, round_interval_days: Number(fixtureInterval) }),
      });
      const data = await res.json();
      if (!res.ok) { showToast(data.error || 'Erro ao gerar confrontos', 'error'); return; }
      showToast(`${data.generated} partidas geradas!`);
      setFixtureModalOpen(false);
      // Refresh matches
      const refreshRes = await fetch(`/api/matches?competition_id=${competitionId}&pageSize=100`, { headers: { Authorization: `Bearer ${token}` } });
      if (refreshRes.ok) { const d = await refreshRes.json(); setMatches(d.data || []); }
    } catch { showToast('Erro de conexão', 'error'); }
    setGeneratingFixtures(false);
  }

  async function deleteFixtures() {
    setDeletingFixtures(true);
    try {
      const res = await fetch(`/api/competitions/${competitionId}/fixtures`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        showToast('Confrontos removidos!');
        setMatches([]);
        setConfirmDeleteFixtures(false);
      } else {
        const d = await res.json();
        showToast(d.error || 'Erro', 'error');
      }
    } catch { showToast('Erro de conexão', 'error'); }
    setDeletingFixtures(false);
  }

  async function handleCreateAward(e: React.FormEvent) {
    e.preventDefault();
    setSavingAward(true);
    try {
      const payload: Record<string, unknown> = { award_type: awardForm.award_type };
      if (awardForm.team_id) payload.team_id = Number(awardForm.team_id);
      if (awardForm.athlete_id) payload.athlete_id = Number(awardForm.athlete_id);
      if (awardForm.custom_label) payload.custom_label = awardForm.custom_label;

      const res = await fetch(`/api/competitions/${competitionId}/awards`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) { showToast(data.error || 'Erro ao criar premiação', 'error'); return; }
      showToast('Premiação criada!');
      setAwardModalOpen(false);
      setAwardForm({ award_type: 'champion', team_id: '', athlete_id: '', custom_label: '' });
      const refreshRes = await fetch(`/api/competitions/${competitionId}/awards`, { headers: { Authorization: `Bearer ${token}` } });
      if (refreshRes.ok) { const d = await refreshRes.json(); setAwards(d.awards || []); }
    } catch { showToast('Erro de conexão', 'error'); }
    setSavingAward(false);
  }

  if (loading) return <div className="text-center py-12 text-slate-400">Carregando competição...</div>;
  if (!competition) return null;

  const FORMAT_LABELS: Record<string, string> = {
    round_robin: 'Pontos Corridos', groups_knockout: 'Grupos + Mata-Mata',
    knockout: 'Mata-Mata', double_knockout: 'Ida e Volta', friendly: 'Amistoso',
  };

  const AWARD_LABELS: Record<string, string> = {
    champion: '🏆 Campeão', runner_up: '🥈 Vice-Campeão', third_place: '🥉 Terceiro Lugar',
    top_scorer: '⚽ Artilheiro', best_player: '⭐ Melhor Jogador',
    best_goalkeeper: '🧤 Melhor Goleiro', fair_play: '🤝 Fair Play', custom: '🎖️ Personalizada',
  };

  return (
    <div className="space-y-6">
      <ToastContainer />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <button onClick={() => router.push('/dashboard/liga/competitions')} className="text-sm text-slate-500 hover:text-slate-300 mb-2 transition-colors">← Voltar</button>
          <h1 className="text-2xl font-bold text-white">{competition.name}</h1>
          <p className="text-slate-400 mt-1">
            {competition.sport_name && <span className="mr-3">{competition.sport_name}</span>}
            {competition.category && <span className="mr-3">• {competition.category}</span>}
            <StatusBadge status={competition.status} />
          </p>
        </div>
        <div className="text-right text-sm text-slate-500">
          {competition.start_date && <div>Início: {new Date(competition.start_date).toLocaleDateString('pt-BR')}</div>}
          {competition.end_date && <div>Término: {new Date(competition.end_date).toLocaleDateString('pt-BR')}</div>}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex overflow-x-auto border-b border-slate-800 gap-1">
        {TABS.map(t => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              tab === t.key
                ? 'border-pitch-500 text-pitch-400'
                : 'border-transparent text-slate-400 hover:text-white hover:border-slate-700'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div className="card">
            <p className="text-sm text-slate-400 mb-1">Formato</p>
            <p className="text-lg font-semibold text-white">{FORMAT_LABELS[competition.format_type] || competition.format_type}</p>
          </div>
          <div className="card">
            <p className="text-sm text-slate-400 mb-1">Equipes Inscritas</p>
            <p className="text-lg font-semibold text-white">{teams.length}{competition.max_teams ? ` / ${competition.max_teams}` : ''}</p>
          </div>
          <div className="card">
            <p className="text-sm text-slate-400 mb-1">Partidas</p>
            <p className="text-lg font-semibold text-white">{matches.length}</p>
          </div>
          <div className="card">
            <p className="text-sm text-slate-400 mb-1">Pontuação</p>
            <p className="text-white">V: {competition.points_win} • E: {competition.points_draw} • D: {competition.points_loss}</p>
          </div>
          <div className="card">
            <p className="text-sm text-slate-400 mb-1">Liga</p>
            <p className="text-white">{competition.league_name}</p>
          </div>
          <div className="card">
            <p className="text-sm text-slate-400 mb-1">Temporada</p>
            <p className="text-white">{competition.season_name || '—'}</p>
          </div>
          {competition.regulations && (
            <div className="card md:col-span-2 lg:col-span-3">
              <p className="text-sm text-slate-400 mb-2">Regulamento</p>
              <p className="text-slate-300 whitespace-pre-wrap text-sm">{competition.regulations}</p>
            </div>
          )}
        </div>
      )}

      {tab === 'teams' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button onClick={() => setRegModalOpen(true)} className="btn-primary px-4 py-2 text-sm">+ Inscrever Equipe</button>
          </div>
          {teams.length === 0 ? (
            <EmptyState message="Nenhuma equipe inscrita" action={() => setRegModalOpen(true)} actionLabel="Inscrever primeira equipe" />
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-slate-400 border-b border-slate-700">
                  <tr>
                    <th className="pb-3 pr-4">Equipe</th>
                    <th className="pb-3 pr-4">Grupo</th>
                    <th className="pb-3 pr-4">Inscrita em</th>
                    <th className="pb-3 pr-4">Status</th>
                    <th className="pb-3">Ações</th>
                  </tr>
                </thead>
                <tbody className="text-slate-300">
                  {teams.map(t => (
                    <tr key={t.id} className="border-b border-slate-800 last:border-0">
                      <td className="py-3 pr-4 font-medium text-white">{t.team_name}</td>
                      <td className="py-3 pr-4 text-slate-400">{t.group_name || '—'}</td>
                      <td className="py-3 pr-4 text-slate-500">{new Date(t.registered_at).toLocaleDateString('pt-BR')}</td>
                      <td className="py-3 pr-4"><StatusBadge status={t.status} /></td>
                      <td className="py-3">
                        {t.status === 'pending' && (
                          <div className="flex gap-2">
                            <button onClick={() => approveTeam(t.id, 'approved')} className="text-green-400 hover:text-green-300 text-xs font-medium">Aprovar</button>
                            <button onClick={() => approveTeam(t.id, 'rejected')} className="text-red-400 hover:text-red-300 text-xs font-medium">Rejeitar</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'standings' && (
        <div className="space-y-6">
          {Object.keys(groupsStandings).length > 1 ? (
            Object.entries(groupsStandings).filter(([k]) => k !== '__overall__').map(([groupId, rows]) => (
              <div key={groupId} className="card">
                <h3 className="text-lg font-semibold text-white mb-4">{rows[0]?.group_name || `Grupo ${groupId}`}</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-slate-400 border-b border-slate-700">
                      <tr>
                        <th className="pb-2 pr-2 w-8">#</th>
                        <th className="pb-2 pr-4">Equipe</th>
                        <th className="pb-2 pr-2 text-center">J</th>
                        <th className="pb-2 pr-2 text-center">V</th>
                        <th className="pb-2 pr-2 text-center">E</th>
                        <th className="pb-2 pr-2 text-center">D</th>
                        <th className="pb-2 pr-2 text-center">GP</th>
                        <th className="pb-2 pr-2 text-center">GC</th>
                        <th className="pb-2 pr-2 text-center">SG</th>
                        <th className="pb-2 text-center font-bold">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-300">
                      {rows.map(r => (
                        <tr key={r.team_id} className="border-b border-slate-800 last:border-0">
                          <td className="py-2 pr-2 text-slate-500">{(r as StandingRow & { position: number }).position}</td>
                          <td className="py-2 pr-4 font-medium text-white">{r.team_name}</td>
                          <td className="py-2 pr-2 text-center">{r.played}</td>
                          <td className="py-2 pr-2 text-center">{r.wins}</td>
                          <td className="py-2 pr-2 text-center">{r.draws}</td>
                          <td className="py-2 pr-2 text-center">{r.losses}</td>
                          <td className="py-2 pr-2 text-center">{r.goals_for}</td>
                          <td className="py-2 pr-2 text-center">{r.goals_against}</td>
                          <td className="py-2 pr-2 text-center">{r.goal_difference}</td>
                          <td className="py-2 text-center font-bold text-pitch-400">{r.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          ) : (
            <div className="card">
              <h3 className="text-lg font-semibold text-white mb-4">Classificação Geral</h3>
              {standings.length === 0 ? (
                <p className="text-slate-500 text-sm">Nenhuma partida finalizada ainda.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="text-slate-400 border-b border-slate-700">
                      <tr>
                        <th className="pb-2 pr-2 w-8">#</th>
                        <th className="pb-2 pr-4">Equipe</th>
                        <th className="pb-2 pr-2 text-center">J</th>
                        <th className="pb-2 pr-2 text-center">V</th>
                        <th className="pb-2 pr-2 text-center">E</th>
                        <th className="pb-2 pr-2 text-center">D</th>
                        <th className="pb-2 pr-2 text-center">GP</th>
                        <th className="pb-2 pr-2 text-center">GC</th>
                        <th className="pb-2 pr-2 text-center">SG</th>
                        <th className="pb-2 pr-2 text-center">%</th>
                        <th className="pb-2 text-center font-bold">Pts</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-300">
                      {standings.map(r => (
                        <tr key={r.team_id} className="border-b border-slate-800 last:border-0">
                          <td className="py-2 pr-2 text-slate-500">{(r as StandingRow & { position: number }).position}</td>
                          <td className="py-2 pr-4 font-medium text-white">{r.team_name}</td>
                          <td className="py-2 pr-2 text-center">{r.played}</td>
                          <td className="py-2 pr-2 text-center">{r.wins}</td>
                          <td className="py-2 pr-2 text-center">{r.draws}</td>
                          <td className="py-2 pr-2 text-center">{r.losses}</td>
                          <td className="py-2 pr-2 text-center">{r.goals_for}</td>
                          <td className="py-2 pr-2 text-center">{r.goals_against}</td>
                          <td className="py-2 pr-2 text-center">{r.goal_difference}</td>
                          <td className="py-2 pr-2 text-center text-slate-500">{r.win_percentage}%</td>
                          <td className="py-2 text-center font-bold text-pitch-400">{r.points}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'matches' && (
        <div className="space-y-4">
          <div className="flex gap-3 justify-end">
            {matches.length > 0 && (
              <button onClick={() => setConfirmDeleteFixtures(true)} className="bg-red-600/10 border border-red-500/30 text-red-400 hover:bg-red-600/20 px-4 py-2 rounded-lg text-sm font-medium transition-colors">
                Remover Confrontos
              </button>
            )}
            <button onClick={() => setFixtureModalOpen(true)} className="btn-primary px-4 py-2 text-sm">Gerar Confrontos</button>
          </div>
          {matches.length === 0 ? (
            <EmptyState message="Nenhuma partida agendada" action={() => setFixtureModalOpen(true)} actionLabel="Gerar confrontos" />
          ) : (
            <div className="space-y-2">
              {matches.map(m => (
                <div key={m.id} className="card flex items-center justify-between py-3 px-4">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <span className="text-xs text-slate-500 w-8 shrink-0">R{m.round || '?'}</span>
                    <div className="flex items-center gap-2 flex-1 min-w-0">
                      <span className={`text-sm font-medium truncate ${m.home_score !== null && m.home_score > (m.away_score ?? 0) ? 'text-white' : 'text-slate-300'}`}>{m.home_team_name}</span>
                      {m.home_score !== null && m.away_score !== null ? (
                        <span className="text-sm font-bold text-pitch-400 px-2">{m.home_score} x {m.away_score}</span>
                      ) : (
                        <span className="text-xs text-slate-600 px-2">vs</span>
                      )}
                      <span className={`text-sm font-medium truncate ${m.away_score !== null && m.away_score > (m.home_score ?? 0) ? 'text-white' : 'text-slate-300'}`}>{m.away_team_name}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 ml-4">
                    <span className="text-xs text-slate-500">{new Date(m.match_date).toLocaleDateString('pt-BR')}</span>
                    <StatusBadge status={m.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'stats' && (
        <div className="space-y-6">
          {statsOverview && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="card">
                <p className="text-sm text-slate-400 mb-1">Partidas</p>
                <p className="text-2xl font-bold text-white">{statsOverview.totalMatches}</p>
              </div>
              <div className="card">
                <p className="text-sm text-slate-400 mb-1">Gols</p>
                <p className="text-2xl font-bold text-pitch-400">{statsOverview.totalGoals}</p>
              </div>
              <div className="card">
                <p className="text-sm text-slate-400 mb-1">Média Gols/Jogo</p>
                <p className="text-2xl font-bold text-blue-400">{statsOverview.avgGoalsPerMatch}</p>
              </div>
              <div className="card">
                <p className="text-sm text-slate-400 mb-1">Equipes</p>
                <p className="text-2xl font-bold text-white">{statsOverview.totalTeams}</p>
              </div>
            </div>
          )}
          <div className="card">
            <h3 className="text-lg font-semibold text-white mb-4">Artilharia</h3>
            {topScorers.length === 0 ? (
              <p className="text-slate-500 text-sm">Nenhum gol registrado ainda.</p>
            ) : (
              <div className="space-y-2">
                {topScorers.map((s, i) => (
                  <div key={s.athlete_id} className="flex items-center justify-between py-2 border-b border-slate-800 last:border-0">
                    <div className="flex items-center gap-3">
                      <span className={`text-sm font-bold w-6 ${i === 0 ? 'text-yellow-400' : i === 1 ? 'text-slate-300' : i === 2 ? 'text-orange-400' : 'text-slate-500'}`}>{i + 1}º</span>
                      <div>
                        <p className="text-sm font-medium text-white">{s.athlete_name}</p>
                        <p className="text-xs text-slate-500">{s.team_name}</p>
                      </div>
                    </div>
                    <span className="text-lg font-bold text-pitch-400">{s.goals}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'awards' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button onClick={() => setAwardModalOpen(true)} className="btn-primary px-4 py-2 text-sm">+ Nova Premiação</button>
          </div>
          {awards.length === 0 ? (
            <EmptyState message="Nenhuma premiação registrada" action={() => setAwardModalOpen(true)} actionLabel="Criar premiação" />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {awards.map(a => (
                <div key={a.id} className="card">
                  <p className="text-lg mb-2">{AWARD_LABELS[a.award_type] || a.award_type}</p>
                  {a.custom_label && <p className="text-sm text-slate-400 mb-1">{a.custom_label}</p>}
                  {a.team_name && <p className="text-white font-medium">{a.team_name}</p>}
                  {a.athlete_name && <p className="text-pitch-400 font-medium">{a.athlete_name}</p>}
                  <p className="text-xs text-slate-500 mt-2">{new Date(a.awarded_at).toLocaleDateString('pt-BR')}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Register Team Modal */}
      <Modal open={regModalOpen} onClose={() => setRegModalOpen(false)} title="Inscrever Equipe">
        <form onSubmit={handleRegisterTeam} className="space-y-4">
          <FormField label="Equipe *">
            <select required className="input-field" value={regTeamId} onChange={e => setRegTeamId(e.target.value)}>
              <option value="">Selecione...</option>
              {availableTeams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            {availableTeams.length === 0 && <p className="text-xs text-yellow-400 mt-1">Todas as equipes ativas já estão inscritas.</p>}
          </FormField>
          <div className="flex gap-3 pt-4 border-t border-slate-800">
            <button type="button" onClick={() => setRegModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={savingReg || availableTeams.length === 0} className="btn-primary flex-1">{savingReg ? 'Inscrivendo...' : 'Inscrever'}</button>
          </div>
        </form>
      </Modal>

      {/* Generate Fixtures Modal */}
      <Modal open={fixtureModalOpen} onClose={() => setFixtureModalOpen(false)} title="Gerar Confrontos">
        <form onSubmit={generateFixtures} className="space-y-4">
          <p className="text-sm text-slate-400">
            Formato: <span className="text-white font-medium">{FORMAT_LABELS[competition.format_type]}</span>
          </p>
          <FormField label="Data Inicial *">
            <input type="date" required className="input-field" value={fixtureDate} onChange={e => setFixtureDate(e.target.value)} />
          </FormField>
          <FormField label="Intervalo entre rodadas (dias)">
            <input type="number" className="input-field" min={1} max={30} value={fixtureInterval} onChange={e => setFixtureInterval(e.target.value)} />
          </FormField>
          <div className="flex gap-3 pt-4 border-t border-slate-800">
            <button type="button" onClick={() => setFixtureModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={generatingFixtures} className="btn-primary flex-1">{generatingFixtures ? 'Gerando...' : 'Gerar'}</button>
          </div>
        </form>
      </Modal>

      {/* Confirm Delete Fixtures */}
      <ConfirmDialog
        open={confirmDeleteFixtures}
        onClose={() => setConfirmDeleteFixtures(false)}
        onConfirm={deleteFixtures}
        loading={deletingFixtures}
        title="Remover Confrontos"
        message="Tem certeza que deseja remover todos os confrontos gerados? Esta ação não pode ser desfeita."
      />

      {/* Create Award Modal */}
      <Modal open={awardModalOpen} onClose={() => setAwardModalOpen(false)} title="Nova Premiação">
        <form onSubmit={handleCreateAward} className="space-y-4">
          <FormField label="Tipo de Premiação *">
            <select className="input-field" value={awardForm.award_type} onChange={e => setAwardForm({ ...awardForm, award_type: e.target.value })}>
              {Object.entries(AWARD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </FormField>
          {awardForm.award_type === 'custom' && (
            <FormField label="Nome da Premiação *">
              <input required className="input-field" value={awardForm.custom_label} onChange={e => setAwardForm({ ...awardForm, custom_label: e.target.value })} placeholder="Ex: Revelação do Campeonato" />
            </FormField>
          )}
          {['champion', 'runner_up', 'third_place', 'fair_play'].includes(awardForm.award_type) && (
            <FormField label="Equipe">
              <select className="input-field" value={awardForm.team_id} onChange={e => setAwardForm({ ...awardForm, team_id: e.target.value })}>
                <option value="">Selecione...</option>
                {teams.filter(t => t.status === 'approved').map(t => <option key={t.team_id} value={t.team_id}>{t.team_name}</option>)}
              </select>
            </FormField>
          )}
          {['top_scorer', 'best_player', 'best_goalkeeper'].includes(awardForm.award_type) && (
            <FormField label="Atleta">
              <input className="input-field" placeholder="ID do atleta" value={awardForm.athlete_id} onChange={e => setAwardForm({ ...awardForm, athlete_id: e.target.value })} />
              <p className="text-xs text-slate-500 mt-1">Informe o ID do atleta inscrito na competição.</p>
            </FormField>
          )}
          <div className="flex gap-3 pt-4 border-t border-slate-800">
            <button type="button" onClick={() => setAwardModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={savingAward} className="btn-primary flex-1">{savingAward ? 'Salvando...' : 'Criar'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}