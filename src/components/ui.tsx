'use client';

import { useState, useEffect } from 'react';

// ===== STATUS BADGE =====
const statusColors: Record<string, string> = {
  active: 'bg-brand-green/10 text-brand-green border-brand-green/20',
  suspended: 'bg-brand-red/10 text-brand-red border-brand-red/20',
  archived: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
  injured: 'bg-brand-orange/10 text-brand-orange border-brand-orange/20',
  free_agent: 'bg-brand-royal/10 text-brand-royal border-brand-royal/20',
  retired: 'bg-purple-500/10 text-purple-400 border-purple-500/20',
  upcoming: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
  ongoing: 'bg-brand-green/10 text-brand-green border-brand-green/20',
  finished: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
  cancelled: 'bg-brand-red/10 text-brand-red border-brand-red/20',
  pending: 'bg-brand-gold/10 text-brand-gold border-brand-gold/20',
  approved: 'bg-brand-green/10 text-brand-green border-brand-green/20',
  rejected: 'bg-brand-red/10 text-brand-red border-brand-red/20',
  inactive: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
  planning: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
  registrations_open: 'bg-brand-gold/10 text-brand-gold border-brand-gold/20',
  registrations_closed: 'bg-brand-orange/10 text-brand-orange border-brand-orange/20',
  scheduled: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20',
  confirmed: 'bg-brand-royal/10 text-brand-royal border-brand-royal/20',
  in_progress: 'bg-brand-green/10 text-brand-green border-brand-green/20',
  halftime: 'bg-brand-orange/10 text-brand-orange border-brand-orange/20',
  postponed: 'bg-brand-gold/10 text-brand-gold border-brand-gold/20',
};

const statusLabels: Record<string, string> = {
  active: 'Ativo',
  suspended: 'Suspenso',
  archived: 'Arquivado',
  injured: 'Lesionado',
  free_agent: 'Free Agent',
  retired: 'Aposentado',
  upcoming: 'Em Breve',
  ongoing: 'Em Andamento',
  finished: 'Finalizado',
  cancelled: 'Cancelado',
  pending: 'Pendente',
  approved: 'Aprovado',
  rejected: 'Rejeitado',
  inactive: 'Inativo',
  planning: 'Planejamento',
  registrations_open: 'Inscrições Abertas',
  registrations_closed: 'Inscrições Encerradas',
  scheduled: 'Agendada',
  confirmed: 'Confirmada',
  in_progress: 'Em Andamento',
  halftime: 'Intervalo',
  postponed: 'Adiada',
};

export function StatusBadge({ status }: { status: string }) {
  const color = statusColors[status] || statusColors.active;
  const label = statusLabels[status] || status;
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${color}`}>
      {label}
    </span>
  );
}

// ===== MODAL =====
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-slate-800">
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

// ===== CONFIRM DIALOG =====
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  loading?: boolean;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative bg-slate-900 border border-slate-700 rounded-xl shadow-2xl w-full max-w-md p-6">
        <h3 className="text-lg font-semibold text-white mb-2">{title}</h3>
        <p className="text-slate-400 mb-6">{message}</p>
        <div className="flex gap-3 justify-end">
          <button onClick={onClose} className="btn-secondary px-4 py-2 text-sm" disabled={loading}>
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            className="btn-danger px-4 py-2 text-sm"
            disabled={loading}
          >
            {loading ? 'Confirmando...' : 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ===== PAGINATION =====
export function Pagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-4 border-t border-slate-800">
      <p className="text-sm text-slate-500">
        Página {page} de {totalPages}
      </p>
      <div className="flex gap-2">
        <button
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          Anterior
        </button>
        <button
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className="px-3 py-1.5 text-sm rounded-lg border border-slate-700 text-slate-300 hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
        >
          Próxima
        </button>
      </div>
    </div>
  );
}

// ===== SEARCH & FILTER BAR =====
export function FilterBar({
  search,
  onSearchChange,
  filters,
  onFilterChange,
  onAdd,
  addLabel,
}: {
  search: string;
  onSearchChange: (v: string) => void;
  filters?: Array<{ key: string; label: string; value: string; options: Array<{ value: string; label: string }> }>;
  onFilterChange?: (key: string, value: string) => void;
  onAdd?: () => void;
  addLabel?: string;
}) {
  return (
    <div className="flex flex-col sm:flex-row gap-3 mb-6">
      <input
        type="text"
        placeholder="Buscar..."
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
        className="input-field flex-1 py-2 text-sm"
      />
      {filters?.map((f) => (
        <select
          key={f.key}
          value={f.value}
          onChange={(e) => onFilterChange?.(f.key, e.target.value)}
          className="input-field py-2 text-sm min-w-[140px]"
        >
          <option value="">{f.label}</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      ))}
      {onAdd && (
        <button onClick={onAdd} className="btn-primary py-2 px-4 text-sm whitespace-nowrap">
          {addLabel || 'Novo'}
        </button>
      )}
    </div>
  );
}

// ===== EMPTY STATE =====
export function EmptyState({ message, action, actionLabel }: { message: string; action?: () => void; actionLabel?: string }) {
  return (
    <div className="text-center py-12">
      <div className="w-16 h-16 bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-4">
        <svg className="w-8 h-8 text-slate-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
        </svg>
      </div>
      <p className="text-slate-400 mb-4">{message}</p>
      {action && actionLabel && (
        <button onClick={action} className="btn-primary px-4 py-2 text-sm">
          {actionLabel}
        </button>
      )}
    </div>
  );
}

// ===== TOAST NOTIFICATION =====
type ToastType = 'success' | 'error' | 'warning';
let toastFn: ((msg: string, type: ToastType) => void) | null = null;

export function showToast(msg: string, type: ToastType = 'success') {
  toastFn?.(msg, type);
}

export function ToastContainer() {
  const [toasts, setToasts] = useState<Array<{ id: number; msg: string; type: ToastType }>>([]);

  useEffect(() => {
    let nextId = 0;
    toastFn = (msg, type) => {
      const id = nextId++;
      setToasts((prev) => [...prev, { id, msg, type }]);
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
    };
    return () => { toastFn = null; };
  }, []);

  const typeStyles: Record<ToastType, string> = {
    success: 'bg-brand-green text-white',
    error: 'bg-brand-red text-white',
    warning: 'bg-brand-orange text-white',
  };

  return (
    <div className="fixed bottom-4 right-4 z-[60] space-y-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`px-4 py-3 rounded-lg shadow-lg text-sm font-medium animate-in slide-in-from-right-4 fade-in duration-300 ${typeStyles[t.type]}`}
        >
          {t.msg}
        </div>
      ))}
    </div>
  );
}

// ===== FORM FIELD HELPERS =====
export function FormField({ label, error, children, hint }: { label: string; error?: string; children: React.ReactNode; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-slate-300">{label}</label>
      {children}
      {hint && !error && <p className="text-xs text-slate-500">{hint}</p>}
      {error && <p className="text-xs text-brand-red">{error}</p>}
    </div>
  );
}