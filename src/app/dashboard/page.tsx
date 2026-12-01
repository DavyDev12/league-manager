export const dynamic = 'force-dynamic';

import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';

export default async function DashboardPage() {
 const user = await getCurrentUser();

 if (!user) {
 redirect('/login');
 }

 // Redirect to role-specific dashboard
 if (user.role === 'superadmin') {
 redirect('/dashboard/superadmin');
 } else {
 redirect('/dashboard/liga');
 }
}