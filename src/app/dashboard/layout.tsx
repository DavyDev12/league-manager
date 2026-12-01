export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';

export default async function DashboardLayout({
 children,
}: {
 children: React.ReactNode;
}) {
 const user = await getCurrentUser();

 if (!user) {
 redirect('/login');
 }

 return (
 <div className="min-h-screen flex bg-navy-950">
 <Sidebar user={user} />
 <div className="flex-1 flex flex-col min-w-0">
 <Header user={user} />
 <main className="flex-1 p-6 overflow-auto">
 {children}
 </main>
 </div>
 </div>
 );
}