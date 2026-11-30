import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, type Sport, type SportConfig } from '@/lib/db';

const updateSportSchema = z.object({
 name: z.string().min(2).optional(),
 icon: z.string().optional().nullable(),
 configs: z.record(z.string()).optional(),
});

export async function GET(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const sportId = parseInt(params.id);
 if (isNaN(sportId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 const db = getDb();
 const sportResult = await db.execute({ sql: 'SELECT * FROM sports WHERE id = ?', args: [sportId] });
 const sport = sportResult.rows[0] as unknown as Sport | undefined;
 if (!sport) return NextResponse.json({ error: 'Modalidade não encontrada' }, { status: 404 });

 const configsResult = await db.execute({ sql: 'SELECT * FROM sport_configs WHERE sport_id = ? ORDER BY config_key', args: [sportId] });
 const leaguesResult = await db.execute({
 sql: `SELECT l.id, l.name, l.status FROM leagues l JOIN league_sports ls ON ls.league_id = l.id WHERE ls.sport_id = ? ORDER BY l.name`,
 args: [sportId],
 });

 return NextResponse.json({ sport, configs: configsResult.rows, leagues: leaguesResult.rows });
}

export async function PATCH(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });
 if (user.role !== 'superadmin') return NextResponse.json({ error: 'Apenas superadministradores podem editar modalidades' }, { status: 403 });

 const sportId = parseInt(params.id);
 if (isNaN(sportId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 try {
 const body = await request.json();
 const validated = updateSportSchema.parse(body);

 const db = getDb();
 const existingResult = await db.execute({ sql: 'SELECT * FROM sports WHERE id = ?', args: [sportId] });
 const existing = existingResult.rows[0] as unknown as Sport | undefined;
 if (!existing) return NextResponse.json({ error: 'Modalidade não encontrada' }, { status: 404 });

 if (validated.name || validated.icon !== undefined) {
 const name = validated.name?.trim() || existing.name;
 const icon = validated.icon ?? existing.icon;
 await db.execute({ sql: 'UPDATE sports SET name = ?, icon = ? WHERE id = ?', args: [name, icon, sportId] });
 }

 if (validated.configs) {
 for (const [key, value] of Object.entries(validated.configs)) {
 await db.execute({
 sql: `INSERT INTO sport_configs (sport_id, config_key, config_value) VALUES (?, ?, ?) ON CONFLICT(sport_id, config_key) DO UPDATE SET config_value = excluded.config_value`,
 args: [sportId, key, value],
 });
 }
 }

 const updatedResult = await db.execute({ sql: 'SELECT * FROM sports WHERE id = ?', args: [sportId] });
 const updated = updatedResult.rows[0] as unknown as Sport;
 const configsResult = await db.execute({ sql: 'SELECT * FROM sport_configs WHERE sport_id = ?', args: [sportId] });

 await logAudit(user.id, 'UPDATE_SPORT', 'sport', sportId, `Updated sport: ${updated.name}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ sport: updated, configs: configsResult.rows });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error updating sport:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}