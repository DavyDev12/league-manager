'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '../../layout';
import { showToast, ToastContainer } from '@/components/ui';

type Competition = { id: number; name: string; status: string };

const REPORT_TYPES = [
 { value: 'teams', label: 'Equipes Cadastradas', desc: 'Lista completa de todas as equipes da liga' },
 { value: 'athletes', label: 'Atletas Cadastrados', desc: 'Todos os atletas registrados com dados pessoais e esportivos' },
 { value: 'standings', label: 'Classificação', desc: 'Tabela de classificação de uma competição (requer competição)' },
 { value: 'matches', label: 'Partidas', desc: 'Todas as partidas de uma competição com resultados (requer competição)' },
 { value: 'disciplinary', label: 'Disciplina', desc: 'Cartões, suspensões e ocorrências disciplinares (requer competição)' },
];

export default function ReportsPage() {
 const { token, user } = useAuth();
 const [reportType, setReportType] = useState('teams');
 const [competitionId, setCompetitionId] = useState('');
 const [competitions, setCompetitions] = useState<Competition[]>([]);
 const [loading, setLoading] = useState(false);
 const [previewData, setPreviewData] = useState<Record<string, unknown>[] | null>(null);
 const [previewCount, setPreviewCount] = useState(0);

 const needsCompetition = ['standings', 'matches', 'disciplinary'].includes(reportType);

 useEffect(() => {
 async function loadCompetitions() {
 if (!token) return;
 try {
 const res = await fetch('/api/competitions?pageSize=100', { headers: { Authorization: `Bearer ${token}` } });
 if (res.ok) { const d = await res.json(); setCompetitions(d.data || []); }
 } catch { /* ignore */ }
 }
 loadCompetitions();
 }, [token]);

 async function handlePreview() {
 if (needsCompetition && !competitionId) { showToast('Selecione uma competição', 'error'); return; }
 setLoading(true);
 setPreviewData(null);
 try {
 const params = new URLSearchParams({ type: reportType, format: 'json' });
 if (competitionId) params.set('competition_id', competitionId);
 const res = await fetch(`/api/reports?${params}`, { headers: { Authorization: `Bearer ${token}` } });
 const data = await res.json();
 if (!res.ok) { showToast(data.error || 'Erro ao gerar relatório', 'error'); return; }
 setPreviewData(data.data || []);
 setPreviewCount(data.count || 0);
 if ((data.data || []).length === 0) showToast('Nenhum dado encontrado para este filtro', 'warning');
 } catch { showToast('Erro de conexão', 'error'); }
 setLoading(false);
 }

 function handleDownloadCSV() {
 if (needsCompetition && !competitionId) { showToast('Selecione uma competição', 'error'); return; }
 const params = new URLSearchParams({ type: reportType, format: 'csv' });
 if (competitionId) params.set('competition_id', competitionId);
 const url = `/api/reports?${params}`;
 // Use fetch to get blob and trigger download with auth header
 fetch(url, { headers: { Authorization: `Bearer ${token}` } })
 .then(res => {
 if (!res.ok) throw new Error('Erro ao baixar');
 return res.blob();
 })
 .then(blob => {
 const a = document.createElement('a');
 a.href = URL.createObjectURL(blob);
 const selected = REPORT_TYPES.find(r => r.value === reportType);
 a.download = `${selected?.label.replace(/\s+/g, '_').toLowerCase() || 'relatorio'}.csv`;
 a.click();
 URL.revokeObjectURL(a.href);
 showToast('Download iniciado!');
 })
 .catch(() => showToast('Erro ao baixar arquivo', 'error'));
 }

 return (
 <div className="space-y-6">
 <ToastContainer />
 <div>
 <h1 className="text-2xl font-bold text-white">Central de Relatórios</h1>
 <p className="text-slate-400 mt-1">Gere relatórios administrativos e esportivos com exportação CSV</p>
 </div>

 <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
 {/* Left: Config panel */}
 <div className="lg:col-span-1 space-y-4">
 <div className="card space-y-4">
 <h3 className="text-sm font-semibold text-brand-gold uppercase tracking-wider">Configurar Relatório</h3>

 <div className="space-y-2">
 <label className="block text-sm font-medium text-slate-300">Tipo de Relatório</label>
 <select
 className="input-field"
 value={reportType}
 onChange={e => { setReportType(e.target.value); setPreviewData(null); }}
 >
 {REPORT_TYPES.map(r => (
 <option key={r.value} value={r.value}>{r.label}</option>
 ))}
 </select>
 <p className="text-xs text-slate-500">{REPORT_TYPES.find(r => r.value === reportType)?.desc}</p>
 </div>

 {needsCompetition && (
 <div className="space-y-2">
 <label className="block text-sm font-medium text-slate-300">Competição *</label>
 <select
 className="input-field"
 value={competitionId}
 onChange={e => setCompetitionId(e.target.value)}
 >
 <option value="">Selecione...</option>
 {competitions.map(c => (
 <option key={c.id} value={c.id}>{c.name} ({c.status})</option>
 ))}
 </select>
 </div>
 )}

 <div className="flex gap-3 pt-2">
 <button onClick={handlePreview} disabled={loading} className="btn-secondary flex-1 text-sm">
 {loading ? 'Carregando...' : 'Visualizar'}
 </button>
 <button onClick={handleDownloadCSV} disabled={loading} className="btn-primary flex-1 text-sm">
 Baixar CSV
 </button>
 </div>
 </div>

 {user?.role === 'superadmin' && (
 <div className="card space-y-4 border-brand-gold/20">
 <h3 className="text-sm font-semibold text-brand-gold uppercase tracking-wider">Relatório Administrativo</h3>
 <p className="text-xs text-slate-400">Acesso exclusivo do superadministrador</p>
 <button
 onClick={() => {
 setLoading(true);
 fetch('/api/reports?type=audit&format=json', { headers: { Authorization: `Bearer ${token}` } })
 .then(r => r.json())
 .then(d => { setPreviewData(d.data || []); setPreviewCount(d.count || 0); setLoading(false); })
 .catch(() => { showToast('Erro', 'error'); setLoading(false); });
 }}
 disabled={loading}
 className="btn-secondary w-full text-sm"
 >
 Visualizar Log de Auditoria
 </button>
 <button
 onClick={() => {
 fetch('/api/reports?type=audit&format=csv', { headers: { Authorization: `Bearer ${token}` } })
 .then(r => r.blob())
 .then(blob => {
 const a = document.createElement('a');
 a.href = URL.createObjectURL(blob);
 a.download = 'auditoria.csv';
 a.click();
 URL.revokeObjectURL(a.href);
 })
 .catch(() => showToast('Erro ao baixar', 'error'));
 }}
 className="btn-primary w-full text-sm"
 >
 Baixar Auditoria CSV
 </button>
 </div>
 )}
 </div>

 {/* Right: Preview */}
 <div className="lg:col-span-2">
 <div className="card min-h-[400px]">
 <div className="flex items-center justify-between mb-4">
 <h3 className="text-sm font-semibold text-brand-gold uppercase tracking-wider">Pré-visualização</h3>
 {previewData && <span className="text-xs text-slate-400">{previewCount} registros</span>}
 </div>

 {!previewData ? (
 <div className="flex flex-col items-center justify-center h-64 text-slate-500">
 <svg className="w-12 h-12 mb-3 opacity-30" fill="none" viewBox="0 0 24 24" stroke="currentColor">
 <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
 </svg>
 <p className="text-sm">Selecione o tipo de relatório e clique em "Visualizar"</p>
 </div>
 ) : previewData.length === 0 ? (
 <div className="flex flex-col items-center justify-center h-64 text-slate-500">
 <p className="text-sm">Nenhum dado encontrado</p>
 </div>
 ) : (
 <div className="overflow-x-auto max-h-[500px] overflow-y-auto rounded-lg border border-slate-700">
 <table className="w-full text-xs text-left">
 <thead className="bg-slate-800 text-slate-300 sticky top-0 z-10">
 <tr>
 {Object.keys(previewData[0]).map(key => (
 <th key={key} className="px-3 py-2 font-medium whitespace-nowrap border-b border-slate-700">{key}</th>
 ))}
 </tr>
 </thead>
 <tbody className="text-slate-400">
 {previewData.slice(0, 200).map((row, i) => (
 <tr key={i} className="border-b border-slate-800 hover:bg-slate-800/50">
 {Object.values(row).map((val, j) => (
 <td key={j} className="px-3 py-1.5 whitespace-nowrap max-w-[200px] truncate">
 {val === null || val === undefined ? <span className="text-slate-600 italic">—</span> : String(val)}
 </td>
 ))}
 </tr>
 ))}
 </tbody>
 </table>
 {previewData.length > 200 && (
 <div className="text-center py-2 text-xs text-slate-500 bg-slate-800/50">
 Mostrando 200 de {previewData.length} registros. Baixe o CSV para ver todos.
 </div>
 )}
 </div>
 )}
 </div>
 </div>
 </div>
 </div>
 );
}