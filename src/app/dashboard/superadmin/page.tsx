'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '../layout';

type Stats = {
  leaguesTotal: number;
  leaguesActive: number;
  leaguesSuspended: number;
  usersTotal: number;
  sportsTotal: number;
  teamsTotal: number;
  athletesTotal: number;
  competitionsOngoing: number;
};

type Activity = {
  id: number;
  user_name: string | null;
  action: string;
  entity_type: string;
  created_at: string;
};

export default function SuperadminDashboard() {
  const { token } = useAuth();
  const [stats, setStats] = useState<Stats | null>(null);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch('/api/dashboard/stats', {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error('Erro ao carregar dados');
        const data = await res.json();
        setStats(data.stats);
        setActivity(data.recentActivity || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erro desconhecido');
      } finally {
        setLoading(false);
      }
    }
    if (token) fetchStats();
  }, [token]);

  if (loading) {
    return <div className="text-slate-400 text-center py-12">Carregando painel...</div>;
  }

  if (error) {
    return <div className="bg-red-500/10 border border-red-500/50 text-red-400 px-4 py-3 rounded-lg">{error}</div>;
  }

  if (!stats) return null;

  const cards = [
    { label: 'Ligas Ativas', value: stats.leaguesActive, sub: `${stats.leaguesTotal} total`, color: 'text-pitch-500' },
    { label: 'Usuários Ativos', value: stats.usersTotal, sub: 'no sistema', color: 'text-blue-500' },
    { label: 'Modalidades', value: stats.sportsTotal, sub: 'cadastradas', color: 'text-purple-500' },
    { label: 'Equipes', value: stats.teamsTotal, sub: 'em todas as ligas', color: 'text-orange-500' },
    { label: 'Atletas', value: stats.athletesTotal, sub: 'cadastrados', color: 'text-cyan-500' },
    { label: 'Competições em Andamento', value: stats.competitionsOngoing, sub: 'ativas agora', color: 'text-yellow-500' },
    { label: 'Ligas Suspensas', value: stats.leaguesSuspended, sub: 'requer atenção', color: 'text-red-500' },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold text-white">Visão Geral</h1>
        <p className="text-slate-400 mt-1">Painel administrativo global da plataforma</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((card) => (
          <div key={card.label} className="card">
            <p className="text-sm text-slate-400 mb-1">{card.label}</p>
            <p className={`text-3xl font-bold ${card.color}`}>{card.value}</p>
            <p className="text-xs text-slate-500 mt-1">{card.sub}</p>
          </div>
        ))}
      </div>

      <div className="card">
        <h2 className="text-lg font-semibold text-white mb-4">Atividades Recentes</h2>
        {activity.length === 0 ? (
          <p className="text-slate-500 text-sm">Nenhuma atividade registrada ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-slate-400 border-b border-slate-700">
                <tr>
                  <th className="pb-3 pr-4">Usuário</th>
                  <th className="pb-3 pr-4">Ação</th>
                  <th className="pb-3 pr-4">Entidade</th>
                  <th className="pb-3">Data</th>
                </tr>
              </thead>
              <tbody className="text-slate-300">
                {activity.map((item) => (
                  <tr key={item.id} className="border-b border-slate-800 last:border-0">
                    <td className="py-3 pr-4">{item.user_name || 'Sistema'}</td>
                    <td className="py-3 pr-4">
                      <span className="inline-block px-2 py-0.5 rounded bg-slate-800 text-xs font-mono">
                        {item.action}
                      </span>
                    </td>
                    <td className="py-3 pr-4 capitalize">{item.entity_type}</td>
                    <td className="py-3 text-slate-500">
                      {new Date(item.created_at).toLocaleString('pt-BR')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}