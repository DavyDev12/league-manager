import { NextRequest, NextResponse } from 'next/server';
import { getUserFromToken } from '@/lib/auth';
import { getDb, paginate } from '@/lib/db';

export async function GET(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  const url = request.nextUrl;
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1'));
  const pageSize = Math.min(50, Math.max(1, parseInt(url.searchParams.get('pageSize') || '20')));
  const unreadOnly = url.searchParams.get('unread') === 'true';

  let whereClause = 'n.user_id = ?';
  const params: unknown[] = [user.id];

  if (unreadOnly) {
    whereClause += ' AND n.is_read = 0';
  }

  const query = `SELECT n.*, l.name as league_name FROM notifications n LEFT JOIN leagues l ON l.id = n.league_id WHERE ${whereClause} ORDER BY n.created_at DESC`;
  const countQuery = `SELECT COUNT(*) as count FROM notifications n WHERE ${whereClause}`;

  const result = paginate(query, countQuery, params, page, pageSize);

  // Also return unread count
  const db = getDb();
  const unreadCount = (db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(user.id) as { c: number }).c;

  return NextResponse.json({ ...result, unreadCount });
}

export async function PATCH(request: NextRequest) {
  const token = request.headers.get('authorization')?.replace('Bearer ', '');
  if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

  const user = getUserFromToken(token);
  if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

  try {
    const body = await request.json();
    const { notification_id, mark_all } = body;

    const db = getDb();

    if (mark_all) {
      db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0').run(user.id);
      return NextResponse.json({ success: true, message: 'Todas as notificações marcadas como lidas' });
    }

    if (notification_id) {
      const result = db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(notification_id, user.id);
      if (result.changes === 0) {
        return NextResponse.json({ error: 'Notificação não encontrada' }, { status: 404 });
      }
      return NextResponse.json({ success: true });
    }

    return NextResponse.json({ error: 'notification_id ou mark_all é obrigatório' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
  }
}