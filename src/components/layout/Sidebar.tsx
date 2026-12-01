'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { User } from '@/lib/types';

const SUPERADMIN_LINKS = [
  { href: '/dashboard/superadmin', label: 'Dashboard', icon: '📊' },
  { href: '/dashboard/superadmin/leagues', label: 'Ligas', icon: '🏆' },
  { href: '/dashboard/superadmin/users', label: 'Usuários', icon: '👥' },
  { href: '/dashboard/superadmin/sports', label: 'Modalidades', icon: '⚽' },
  { href: '/dashboard/superadmin/audit', label: 'Auditoria', icon: '📋' },
  { href: '/dashboard/superadmin/settings', label: 'Configurações', icon: '⚙️' },
];

const LIGA_LINKS = [
  { href: '/dashboard/liga', label: 'Dashboard', icon: '📊' },
  { href: '/dashboard/liga/teams', label: 'Equipes', icon: '🛡️' },
  { href: '/dashboard/liga/athletes', label: 'Atletas', icon: '🏃' },
  { href: '/dashboard/liga/staff', label: 'Staff', icon: '👔' },
  { href: '/dashboard/liga/competitions', label: 'Competições', icon: '🏟️' },
  { href: '/dashboard/liga/transfers', label: 'Transferências', icon: '🔄' },
  { href: '/dashboard/liga/reports', label: 'Relatórios', icon: '📈' },
];

export function Sidebar({ user }: { user: User }) {
  const pathname = usePathname();
  const links = user.role === 'superadmin' ? SUPERADMIN_LINKS : LIGA_LINKS;

  return (
    <aside className="w-64 bg-navy-900 border-r border-navy-800 flex flex-col hidden md:flex">
      <div className="p-6 border-b border-navy-800">
        <Link href="/dashboard" className="block">
          <h2 className="text-xl font-bold text-white">
            League <span className="text-gold-400">Manager</span>
          </h2>
        </Link>
        <p className="text-xs text-gray-500 mt-1 uppercase tracking-wider">
          {user.role === 'superadmin' ? 'Super Admin' : 'Admin Liga'}
        </p>
      </div>

      <nav className="flex-1 p-4 space-y-1 overflow-y-auto">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className={`sidebar-link ${pathname === link.href ? 'active' : ''}`}
          >
            <span className="text-lg">{link.icon}</span>
            <span className="font-medium">{link.label}</span>
          </Link>
        ))}
      </nav>

      <div className="p-4 border-t border-navy-800">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-10 h-10 rounded-full bg-gold-500 flex items-center justify-center text-navy-900 font-bold">
            {user.name.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-white truncate">{user.name}</p>
            <p className="text-xs text-gray-500 truncate">{user.email}</p>
          </div>
        </div>
        <form action="/api/auth/logout" method="POST">
          <button
            type="submit"
            className="w-full btn-secondary text-sm py-2"
          >
            Sair
          </button>
        </form>
      </div>
    </aside>
  );
}