import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getUserFromToken } from '@/lib/auth';
import { getDb, logAudit, userHasLeagueAccess, type Staff } from '@/lib/db';

const DIRIGENTE_ROLES = ['presidente', 'vice_presidente', 'diretor', 'coordenador', 'representante', 'responsavel_equipe'];
const COMISSAO_ROLES = ['tecnico', 'auxiliar_tecnico', 'preparador_fisico', 'preparador_goleiros', 'fisioterapeuta', 'medico', 'analista_desempenho', 'outro'];

const updateStaffSchema = z.object({
 name: z.string().min(2).optional(),
 role: z.string().min(1).optional(),
 start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
 end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
 phone: z.string().optional().nullable(),
 email: z.string().email().optional().nullable(),
 status: z.enum(['active', 'inactive']).optional(),
});

export async function GET(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const staffId = parseInt(params.id);
 if (isNaN(staffId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 const db = getDb();
 const staffResult = await db.execute({
 sql: `SELECT s.*, t.name as team_name, l.name as league_name FROM staff s LEFT JOIN teams t ON t.id = s.team_id LEFT JOIN leagues l ON l.id = s.league_id WHERE s.id = ?`,
 args: [staffId],
 });
 const staff = staffResult.rows[0] as unknown as (Staff & { team_name: string; league_name: string }) | undefined;

 if (!staff) return NextResponse.json({ error: 'Membro não encontrado' }, { status: 404 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, staff.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 return NextResponse.json({ staff });
}

export async function PATCH(
 request: NextRequest,
 { params }: { params: { id: string } }
) {
 const token = request.headers.get('authorization')?.replace('Bearer ', '');
 if (!token) return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });

 const user = await getUserFromToken(token);
 if (!user) return NextResponse.json({ error: 'Token inválido ou usuário suspenso' }, { status: 401 });

 const staffId = parseInt(params.id);
 if (isNaN(staffId)) return NextResponse.json({ error: 'ID inválido' }, { status: 400 });

 try {
 const body = await request.json();
 const validated = updateStaffSchema.parse(body);

 const db = getDb();

 const existingResult = await db.execute({ sql: 'SELECT * FROM staff WHERE id = ?', args: [staffId] });
 const existing = existingResult.rows[0] as unknown as Staff | undefined;
 if (!existing) return NextResponse.json({ error: 'Membro não encontrado' }, { status: 404 });

 if (user.role === 'admin_liga' && !(await userHasLeagueAccess(user.id, existing.league_id))) {
 return NextResponse.json({ error: 'Acesso negado a esta liga' }, { status: 403 });
 }

 if (validated.role) {
 if (existing.category === 'dirigente' && !DIRIGENTE_ROLES.includes(validated.role)) {
 return NextResponse.json({ error: `Função inválida para dirigente. Opções: ${DIRIGENTE_ROLES.join(', ')}` }, { status: 400 });
 }
 if (existing.category === 'comissao_tecnica' && !COMISSAO_ROLES.includes(validated.role)) {
 return NextResponse.json({ error: `Função inválida para comissão técnica. Opções: ${COMISSAO_ROLES.join(', ')}` }, { status: 400 });
 }
 }

 const fields: string[] = [];
 const values: unknown[] = [];

 const fieldMap: Record<string, string> = {
 name: 'name', role: 'role', start_date: 'start_date',
 end_date: 'end_date', phone: 'phone', email: 'email', status: 'status',
 };

 for (const [key, col] of Object.entries(fieldMap)) {
 if (key in validated) {
 fields.push(`${col} = ?`);
 values.push((validated as Record<string, unknown>)[key]);
 }
 }

 if (fields.length > 0) {
 fields.push('updated_at = CURRENT_TIMESTAMP');
 values.push(staffId);
 await db.execute({ sql: `UPDATE staff SET ${fields.join(', ')} WHERE id = ?`, args: values as any[] });
 }

 const updatedResult = await db.execute({ sql: 'SELECT * FROM staff WHERE id = ?', args: [staffId] });
 const updated = updatedResult.rows[0] as unknown as Staff;

 await logAudit(user.id, 'UPDATE_STAFF', 'staff', staffId, `Updated ${updated.category}/${updated.role}: ${updated.name}`, request.headers.get('x-forwarded-for'));

 return NextResponse.json({ staff: updated });
 } catch (error) {
 if (error instanceof z.ZodError) {
 return NextResponse.json({ error: error.errors[0].message }, { status: 400 });
 }
 console.error('Error updating staff:', error);
 return NextResponse.json({ error: 'Erro interno do servidor' }, { status: 500 });
 }
}