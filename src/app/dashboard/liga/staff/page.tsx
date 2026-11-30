'use client';

import { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../../layout';
import { StatusBadge, Modal, FilterBar, Pagination, EmptyState, showToast, ToastContainer, FormField } from '@/components/ui';

type StaffMember = {
 id: number; name: string; team_id: number; league_id: number;
 category: 'dirigente' | 'comissao_tecnica'; role: string;
 start_date: string | null; end_date: string | null;
 phone: string | null; email: string | null; status: string;
 created_at: string; team_name: string; league_name: string;
};

type Team = { id: number; name: string };

const DIRIGENTE_ROLES = [
 { value: 'presidente', label: 'Presidente' },
 { value: 'vice_presidente', label: 'Vice-Presidente' },
 { value: 'diretor', label: 'Diretor' },
 { value: 'coordenador', label: 'Coordenador' },
 { value: 'representante', label: 'Representante' },
 { value: 'responsavel_equipe', label: 'Responsável pela Equipe' },
];

const COMISSAO_ROLES = [
 { value: 'tecnico', label: 'Técnico' },
 { value: 'auxiliar_tecnico', label: 'Auxiliar Técnico' },
 { value: 'preparador_fisico', label: 'Preparador Físico' },
 { value: 'preparador_goleiros', label: 'Preparador de Goleiros' },
 { value: 'fisioterapeuta', label: 'Fisioterapeuta' },
 { value: 'medico', label: 'Médico' },
 { value: 'analista_desempenho', label: 'Analista de Desempenho' },
 { value: 'outro', label: 'Outro' },
];

export default function StaffPage() {
 const { token } = useAuth();
 const [staff, setStaff] = useState<StaffMember[]>([]);
 const [total, setTotal] = useState(0);
 const [page, setPage] = useState(1);
 const [search, setSearch] = useState('');
 const [categoryFilter, setCategoryFilter] = useState('');
 const [loading, setLoading] = useState(true);
 const [modalOpen, setModalOpen] = useState(false);
 const [editingId, setEditingId] = useState<number | null>(null);
 const [saving, setSaving] = useState(false);
 const [teams, setTeams] = useState<Team[]>([]);
 const [leagueId, setLeagueId] = useState<string>('');
 const [userLeagues, setUserLeagues] = useState<Array<{ id: number; name: string }>>([]);

 const [form, setForm] = useState({
 name: '', team_id: '', category: 'dirigente' as 'dirigente' | 'comissao_tecnica',
 role: '', start_date: '', end_date: '', phone: '', email: '',
 });

 useEffect(() => {
 async function loadLeagues() {
 if (!token) return;
 const res = await fetch('/api/dashboard/stats', { headers: { Authorization: `Bearer ${token}` } });
 if (res.ok) {
 const data = await res.json();
 const leagues = data.leagues || [];
 setUserLeagues(leagues);
 if (leagues.length === 1) setLeagueId(String(leagues[0].id));
 }
 }
 loadLeagues();
 }, [token]);

 useEffect(() => {
 async function loadTeams() {
 if (!token || !leagueId) return;
 const res = await fetch(`/api/teams?league_id=${leagueId}&pageSize=100`, { headers: { Authorization: `Bearer ${token}` } });
 if (res.ok) { const d = await res.json(); setTeams(d.data || []); }
 }
 loadTeams();
 }, [token, leagueId]);

 const fetchStaff = useCallback(async () => {
 setLoading(true);
 try {
 const params = new URLSearchParams({ page: String(page), pageSize: '20' });
 if (search) params.set('search', search);
 if (categoryFilter) params.set('category', categoryFilter);
 if (leagueId) params.set('league_id', leagueId);
 const res = await fetch(`/api/staff?${params}`, { headers: { Authorization: `Bearer ${token}` } });
 if (res.ok) { const data = await res.json(); setStaff(data.data); setTotal(data.total); }
 } catch { /* ignore */ }
 setLoading(false);
 }, [token, page, search, categoryFilter, leagueId]);

 useEffect(() => { fetchStaff(); }, [fetchStaff]);

 function openCreate() {
 setEditingId(null);
 setForm({ name: '', team_id: '', category: 'dirigente', role: '', start_date: '', end_date: '', phone: '', email: '' });
 setModalOpen(true);
 }

 async function handleSave(e: React.FormEvent) {
 e.preventDefault();
 if (!leagueId && userLeagues.length > 0) { showToast('Selecione uma liga', 'error'); return; }
 if (!form.team_id) { showToast('Selecione uma equipe', 'error'); return; }
 if (!form.role) { showToast('Selecione uma função', 'error'); return; }
 setSaving(true);
 try {
 const payload = {
 ...form,
 league_id: editingId ? undefined : Number(leagueId),
 team_id: Number(form.team_id),
 start_date: form.start_date || null,
 end_date: form.end_date || null,
 };
 const url = editingId ? `/api/staff/${editingId}` : '/api/staff';
 const method = editingId ? 'PATCH' : 'POST';
 const res = await fetch(url, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
 const data = await res.json();
 if (!res.ok) { showToast(data.error || 'Erro ao salvar', 'error'); return; }
 showToast(editingId ? 'Membro atualizado!' : 'Membro cadastrado!');
 setModalOpen(false);
 fetchStaff();
 } catch { showToast('Erro de conexão', 'error'); }
 setSaving(false);
 }

 const roleOptions = form.category === 'dirigente' ? DIRIGENTE_ROLES : COMISSAO_ROLES;

 return (
 <div className="space-y-6">
 <ToastContainer />
 <div>
 <h1 className="text-2xl font-bold text-white">Dirigentes e Comissão Técnica</h1>
 <p className="text-slate-400 mt-1">Gerencie o staff das equipes da sua liga</p>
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
 filters={[{ key: 'category', label: 'Categoria', value: categoryFilter,
 options: [{ value: 'dirigente', label: 'Dirigente' }, { value: 'comissao_tecnica', label: 'Comissão Técnica' }] }]}
 onFilterChange={(k, v) => { setCategoryFilter(v); setPage(1); }}
 onAdd={openCreate} addLabel="+ Novo Membro"
 />

 {loading ? (
 <div className="text-center py-12 text-slate-400">Carregando...</div>
 ) : staff.length === 0 ? (
 <EmptyState message="Nenhum membro encontrado" action={openCreate} actionLabel="Cadastrar primeiro membro" />
 ) : (
 <div className="card overflow-x-auto">
 <table className="w-full text-sm text-left">
 <thead className="text-slate-400 border-b border-slate-700">
 <tr>
 <th className="pb-3 pr-4">Nome</th>
 <th className="pb-3 pr-4">Equipe</th>
 <th className="pb-3 pr-4">Categoria</th>
 <th className="pb-3 pr-4">Função</th>
 <th className="pb-3 pr-4">Período</th>
 <th className="pb-3 pr-4">Status</th>
 <th className="pb-3">Ações</th>
 </tr>
 </thead>
 <tbody className="text-slate-300">
 {staff.map((s) => (
 <tr key={s.id} className="border-b border-slate-800 last:border-0 hover:bg-slate-800/50 transition-colors">
 <td className="py-3 pr-4 font-medium text-white">{s.name}</td>
 <td className="py-3 pr-4 text-slate-400">{s.team_name}</td>
 <td className="py-3 pr-4">
 <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${s.category === 'dirigente' ? 'bg-blue-500/10 text-blue-400' : 'bg-purple-500/10 text-purple-400'}`}>
 {s.category === 'dirigente' ? 'Dirigente' : 'Comissão'}
 </span>
 </td>
 <td className="py-3 pr-4 text-slate-400 capitalize">{s.role.replace(/_/g, ' ')}</td>
 <td className="py-3 pr-4 text-slate-500 text-xs">
 {s.start_date ? new Date(s.start_date).toLocaleDateString('pt-BR') : '—'}
 {s.end_date ? ` → ${new Date(s.end_date).toLocaleDateString('pt-BR')}` : ''}
 </td>
 <td className="py-3 pr-4"><StatusBadge status={s.status} /></td>
 <td className="py-3">
 <button onClick={() => { setEditingId(s.id); setForm({ name: s.name, team_id: String(s.team_id), category: s.category, role: s.role, start_date: s.start_date || '', end_date: s.end_date || '', phone: s.phone || '', email: s.email || '' }); setModalOpen(true); }} className="text-pitch-500 hover:text-pitch-400 text-xs font-medium">Editar</button>
 </td>
 </tr>
 ))}
 </tbody>
 </table>
 </div>
 )}

 <Pagination page={page} totalPages={Math.ceil(total / 20)} onPageChange={setPage} />

 <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? 'Editar Membro' : 'Novo Membro'}>
 <form onSubmit={handleSave} className="space-y-4">
 <FormField label="Nome Completo *">
 <input required className="input-field" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
 </FormField>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <FormField label="Equipe *">
 <select required className="input-field" value={form.team_id} onChange={e => setForm({ ...form, team_id: e.target.value })}>
 <option value="">Selecione...</option>
 {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
 </select>
 </FormField>
 <FormField label="Categoria *">
 <select className="input-field" value={form.category} onChange={e => setForm({ ...form, category: e.target.value as 'dirigente' | 'comissao_tecnica', role: '' })}>
 <option value="dirigente">Dirigente</option>
 <option value="comissao_tecnica">Comissão Técnica</option>
 </select>
 </FormField>
 </div>
 <FormField label="Função *">
 <select required className="input-field" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
 <option value="">Selecione...</option>
 {roleOptions.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
 </select>
 </FormField>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <FormField label="Data Início"><input type="date" className="input-field" value={form.start_date} onChange={e => setForm({ ...form, start_date: e.target.value })} /></FormField>
 <FormField label="Data Fim"><input type="date" className="input-field" value={form.end_date} onChange={e => setForm({ ...form, end_date: e.target.value })} /></FormField>
 </div>
 <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
 <FormField label="Telefone"><input className="input-field" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} /></FormField>
 <FormField label="Email"><input type="email" className="input-field" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></FormField>
 </div>
 <div className="flex gap-3 pt-4 border-t border-slate-800">
 <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary flex-1">Cancelar</button>
 <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Salvando...' : 'Salvar'}</button>
 </div>
 </form>
 </Modal>
 </div>
 );
}