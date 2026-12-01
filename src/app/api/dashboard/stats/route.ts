import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { initDatabase, dbExec } from '@/lib/db';

export async function GET() {
 const user = await getCurrentUser();
 if (!user) {
 return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
 }

 await initDatabase();

 const queries = user.role === 'superadmin'
 ? [
 dbExec('SELECT COUNT(*) as count FROM leagues', []),
 dbExec('SELECT COUNT(*) as count FROM users', []),
 dbExec('SELECT COUNT(*) as count FROM teams', []),
 dbExec('SELECT COUNT(*) as count FROM athletes', []),
 dbExec('SELECT COUNT(*) as count FROM competitions', []),
 ]
 : [
 dbExec('SELECT COUNT(*) as count FROM teams t JOIN leagues l ON t.league_id = l.id WHERE l.responsible_user_id = ?', [user.id]),
 dbExec('SELECT COUNT(*) as count FROM athletes a JOIN teams t ON a.team_id = t.id JOIN leagues l ON t.league_id = l.id WHERE l.responsible_user_id = ?', [user.id]),
 dbExec('SELECT COUNT(*) as count FROM competitions c JOIN leagues l ON c.league_id = l.id WHERE l.responsible_user_id = ?', [user.id]),
 ];

 const results = await Promise.all(queries);

 const stats = user.role === 'superadmin'
 ? {
 leagues: Number((results[0]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 users: Number((results[1]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 teams: Number((results[2]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 athletes: Number((results[3]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 competitions: Number((results[4]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 }
 : {
 teams: Number((results[0]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 athletes: Number((results[1]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 competitions: Number((results[2]?.rows[0] as Record<string, unknown>)?.count ?? 0),
 };

 return NextResponse.json(stats);
}