'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useAuth } from '../../layout';
import { StatusBadge, Modal, FilterBar, Pagination, EmptyState, showToast, ToastContainer, FormField } from '@/components/ui';

type Competition = {
  id: number; name: string; league_id: number; sport_id: number | null; season_id: number | null;
  category: string | null; age_range: string | null; format_type: string; max_teams: number | null;
  status: string; start_date: string | null; end_date: string | null; created_at: string;
  league_name: string; season_name: string | null; sport_name: string | null;
};

type Sport = { id: number; name: string };

const FORMAT_LABELS: Record<string, string> = {
  round_robin: 'Pontos Corridos',
  groups_knockout: 'Grupos + Mata-Mata',
  knockout: 'Mata-Mata',
  double_knockout: 'Ida e Volta',
  friendly: 'Amistoso',
};

const STATUS_LABELS: Record<string, string> = {
  planning: 'Planejamento',
  registrations_open: 'Inscrições Abertas',
  registrations_closed: 'Inscrições Encerradas',
  ongoing: 'Em Andamento',
  finished: 'Finalizada',
  cancelled: 'Cancelada',
};

export default function CompetitionsPage() {
  const { token } = useAuth();
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [sports, setSports] = useState<Sport[]>([]);
  const [leagueId, setLeagueId] = useState<string>('');
  const [userLeagues, setUserLeagues] = useState<Array<{ id: number; name: string }>>([]);

  const [form, setForm] = useState({
    name: '', sport_id: '', category: '', age_range: '', format_type: 'round_robin',
    max_teams: '', points_win: '3', points_draw: '1', points_loss: '0',
    start_date: '', end_date: '', regulations: '',
  });

  useEffect(() => {
    async function loadInit() {
      if (!token) return;
      const [statsRes, sportsRes] = await Promise.all([
        fetch('/api/dashboard/stats', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/sports', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      if (statsRes.ok) {
        const d = await statsRes.json();
        const leagues = d.leagues || [];
        setUserLeagues(leagues);
        if (leagues.length === 1) setLeagueId(String(leagues[0].id));
      }
      if (sportsRes.ok) { const d = await sportsRes.json(); setSports(d.sports); }
    }
    loadInit();
  }, [token]);

  const fetchCompetitions = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '20' });
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      if (leagueId) params.set('league_id', leagueId);
      const res = await fetch(`/api/competitions?${params}`, { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) { const data = await res.json(); setCompetitions(data.data); setTotal(data.total); }
    } catch { /* ignore */ }
    setLoading(false);
  }, [token, page, search, statusFilter, leagueId]);

  useEffect(() => { fetchCompetitions(); }, [fetchCompetitions]);

  function openCreate() {
    setEditingId(null);
    setForm({ name: '', sport_id: '', category: '', age_range: '', format_type: 'round_robin', max_teams: '', points_win: '3', points_draw: '1', points_loss: '0', start_date: '', end_date: '', regulations: '' });
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!leagueId && userLeagues.length > 0) { showToast('Selecione uma liga', 'error'); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        league_id: editingId ? undefined : Number(leagueId),
        sport_id: form.sport_id ? Number(form.sport_id) : null,
        max_teams: form.max_teams ? Number(form.max_teams) : null,
        points_win: Number(form.points_win),
        points_draw: Number(form.points_draw),
        points_loss: Number(form.points_loss),
      };
      const url = editingId ? `/api/competitions/${editingId}` : '/api/competitions';
      const method = editingId ? 'PATCH' : 'POST';
      const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const data = await res.json();
      if (!res.ok) { showToast(data.error || 'Erro ao salvar', 'error'); return; }
      showToast(editingId ? 'Competição atualizada!' : 'Competição criada!');
      setModalOpen(false);
      fetchCompetitions();
    } catch { showToast('Erro de conexão', 'error'); }
    setSaving(false);
  }

  return (
    <div className="space-y-6">
      <ToastContainer />
      <div>
        <h1 className="text-2xl font-bold text-white">Competições</h1>
        <p className="text-slate-400 mt-1">Gerencie campeonatos, temporadas e formatos de disputa</p>
      </div>

      {userLeagues.length > 1 && (
        <div className="flex gap-2 flex-wrap">
          {userLeagues.map(l => (
            <button key={l.id} onClick={() => { setLeagueId(String(l.id)); setPage(1); }}
              className={`px-4 py-2 rounded-lg text-sm font-medium border transition-colors ${leagueId === String(l.id) ? 'bg-pitch-600/20 border-pitch-500 text-pitch-400' : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-600'}`}>
              {l.name}
            </button>
          ))}
        </div>
      )}

      <FilterBar
        search={search} onSearchChange={(v) => { setSearch(v); setPage(1); }}
        filters={[{ key: 'status', label: 'Status', value: statusFilter,
          options: Object.entries(STATUS_LABELS).map(([k, v]) => ({ value: k, label: v })) }]}
        onFilterChange={(k, v) => { setStatusFilter(v); setPage(1); }}
        onAdd={openCreate} addLabel="+ Nova Competição"
      />

      {loading ? (
        <div className="text-center py-12 text-slate-400">Carregando...</div>
      ) : competitions.length === 0 ? (
        <EmptyState message="Nenhuma competição encontrada" action={openCreate} actionLabel="Criar primeira competição" />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-slate-400 border-b border-slate-700">
              <tr>
                <th className="pb-3 pr-4">Competição</th>
                <th className="pb-3 pr-4">Formato</th>
                <th className="pb-3 pr-4">Modalidade</th>
                <th className="pb-3 pr-4">Período</th>
                <th className="pb-3 pr-4">Status</th>
                <th className="pb-3">Ações</th>
              </tr>
            </thead>
            <tbody className="text-slate-300">
              {competitions.map((c) => (
                <tr key={c.id} className="border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors">
                  <td className="py-3 pr-4">
                    <Link href={`/dashboard/liga/competitions/${c.id}`} className="font-medium text-white hover:text-pitch-400 transition-colors">
                      {c.name}
                    </Link>
                    {c.category && <div className="text-xs text-slate-500">{c.category}</div>}
                  </td>
                  <td className="py-3 pr-4 text-slate-400">{FORMAT_LABELS[c.format_type] || c.format_type}</td>
                  <td className="py-3 pr-4 text-slate-400">{c.sport_name || '—'}</td>
                  <td className="py-3 pr-4 text-slate-500 text-xs">
                    {c.start_date ? new Date(c.start_date).toLocaleDateString('pt-BR') : '—'}
                    {c.end_date ? ` → ${new Date(c.end_date).toLocaleDateString('pt-BR')}` : ''}
                  </td>
                  <td className="py-3 pr-4"><StatusBadge status={c.status} /></td>
                  <td className="py-3">
                    <Link href={`/dashboard/liga/competitions/${c.id}`} className="text-pitch-500 hover:text-pitch-400 text-xs font-medium">
                      Gerenciar
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pagination page={page} totalPages={Math.ceil(total / 20)} onPageChange={setPage} />

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Editar Competição' : 'Nova Competição'}>
        <form onSubmit={handleSave} className="space-y-4">
          <FormField label="Nome da Competição *">
            <input required className="input-field" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Modalidade">
              <select className="input-field" value={form.sport_id} onChange={e => setForm({ ...form, sport_id: e.target.value })}>
                <option value="">Não especificada</option>
                {sports.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </FormField>
            <FormField label="Categoria">
              <input className="input-field" placeholder="Ex: Sub-17, Adulto, Feminino" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <FormField label="Formato *">
              <select className="input-field" value={form.format_type} onChange={e => setForm({ ...form, format_type: e.target.value })}>
                {Object.entries(FORMAT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </FormField>
            <FormField label="Faixa Etária">
              <input className="input-field" placeholder="Ex: 15-17 anos" value={form.age_range} onChange={e => setForm({ ...form, age_range: e.target.value })} />
            </FormField>
            <FormField label="Máx. Equipes">
              <input type="number" className="input-field" min={2} value={form.max_teams} onChange={e => setForm({ ...form, max_teams: e.target.value })} />
            </FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <FormField label="Pts Vitória"><input type="number" className="input-field" min={0} value={form.points_win} onChange={e => setForm({ ...form, points_win: e.target.value })} /></FormField>
            <FormField label="Pts Empate"><input type="number" className="input-field" min={0} value={form.points_draw} onChange={e => setForm({ ...form, points_draw: e.target.value })} /></FormField>
            <FormField label="Pts Derrota"><input type="number" className="input-field" min={0} value={form.points_loss} onChange={e => setForm({ ...form, points_loss: e.target.value })} /></FormField>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Data Início"><input type="date" className="input-field" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} /></FormField>
            <FormField label="Data Término"><input type="date" className="input-field" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} /></FormField>
          </div>
          <FormField label="Regulamento">
            <textarea className="input-field min-h-[80px]" value={form.regulations} onChange={e => setForm({ ...form, regulations: e.target.value })} placeholder="Cole ou digite o regulamento da competição..." />
          </FormField>
          <div className="flex gap-3 pt-4 border-t border-slate-800">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
            <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Salvando...' : 'Salvar'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}