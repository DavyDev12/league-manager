# League Manager - Plataforma de Gestão Esportiva Multiligas

Plataforma profissional para gestão de ligas esportivas multiesportivas com arquitetura multiliga, hierarquia de usuários e isolamento de dados.

## PARTE 1 — Implementação Concluída

### 1. O que foi implementado

- **Arquitetura multiliga**: plataforma central com múltiplas ligas independentes, cada uma com seus próprios dados, usuários e permissões
- **Hierarquia de usuários**: superadmin (acesso global) e admin_liga (acesso restrito às suas ligas)
- **Autenticação JWT**: login seguro, tokens com expiração de 7 dias, proteção de rotas via middleware
- **Registro removido**: acesso privado, apenas superadmin cria admin_liga, admin_liga cria colaboradores da sua liga
- **Seed automático**: primeiro superadmin criado automaticamente na inicialização do banco
- **Dashboard superadmin**: métricas globais (ligas, usuários, equipes, atletas, modalidades, competições), atividades recentes
- **Dashboard admin_liga**: métricas escopadas às ligas do usuário, lista de ligas vinculadas, atividades recentes
- **Layout responsivo**: sidebar com navegação contextual por role, mobile-friendly
- **API de gestão de usuários**: CRUD protegido por permissões hierárquicas
- **Auditoria**: log de ações críticas (login, criação/edição/exclusão de usuários, atribuição de ligas)
- **Isolamento de dados**: queries escopadas por league_id, admin_liga só vê dados das suas ligas

### 2. Tabelas criadas

| Tabela | Descrição |
|---|---|
| `users` | Usuários do sistema (superadmin, admin_liga) com status active/suspended |
| `leagues` | Ligas esportivas com nome, descrição, modalidade e status |
| `league_users` | Vínculo N:N entre usuários e ligas com role (admin, operator, collaborator) e permissions JSON |
| `sports` | Modalidades esportivas (seed padrão: Futebol, Futsal, Basquete, Vôlei, Handebol, Tênis de Mesa, E-Sports) |
| `teams` | Equipes vinculadas a uma liga |
| `athletes` | Atletas vinculados a liga e opcionalmente a equipe |
| `competitions` | Campeonatos/competições dentro de uma liga com temporada e status |
| `matches` | Partidas entre equipes dentro de uma competição |
| `transfers` | Transferências de atletas entre equipes com aprovação |
| `audit_logs` | Registro de auditoria de todas as ações administrativas |

Índices criados em todas as chaves estrangeiras e campos de busca frequente.

### 3. Políticas de segurança configuradas

- **Senhas**: hash bcrypt com 12 rounds
- **JWT**: token assinado com segredo configurável, expiração de 7 dias
- **Middleware Next.js**: protege todas as rotas `/dashboard/*`, redireciona para `/login` sem token
- **Proteção de rotas no frontend**: AuthContext valida token e role, redireciona se incompatível
- **API protegida**: todas as rotas `/api/users` exigem Bearer token válido e verificam permissões hierárquicas
- **Superadmin não pode ser deletado** se for o último restante
- **Usuário suspenso** não consegue fazer login nem acessar APIs
- **Admin_liga não pode gerenciar superadmins** nem usuários fora das suas ligas
- **Auditoria automática**: login (sucesso/falha), criação/edição/exclusão de usuários, atribuição de ligas
- **Isolamento por liga**: todas as queries de admin_liga filtram por `league_id` via JOIN em `league_users`

> **Nota**: Como SQLite não suporta RLS nativo (recurso do PostgreSQL/Supabase), o isolamento é garantido na camada de aplicação. Todas as funções de acesso a dados verificam `userHasLeagueAccess()` ou filtram por `leagueIds` do usuário. Para produção com RLS real, migrar para Supabase/PostgreSQL.

### 4. O que depende de configuração externa

| Item | Detalhe |
|---|---|
| `JWT_SECRET` | Definir em `.env.local` — usar string aleatória forte em produção |
| `SUPERADMIN_EMAIL` | Opcional, padrão `admin@leaguemanager.com` |
| `SUPERADMIN_PASSWORD` | Opcional, padrão `ChangeMe123!` — **alterar imediatamente após primeiro login** |
| Node.js 18+ | Requerido para Next.js 14 |
| `npm install` | Instalar dependências antes de rodar |

### 5. Problemas encontrados e decisões

- **SQLite vs Supabase**: conforme decisão do usuário, mantido SQLite local. Isolamento via aplicação, não RLS. Migração para Supabase recomendada para produção.
- **Registro público removido**: conforme requisito de plataforma privada. Criação de usuários apenas via API protegida.
- **Roles simplificados**: atleta não é role de sistema nesta fase. Atleta é entidade de dado gerenciada pelo admin_liga. Portal do atleta será adicionado em etapa futura.
- **better-sqlite3 é síncrono**: funciona bem para volumes pequenos/médios. Para alta concorrência, considerar migração para PostgreSQL.

### 6. Confirmação de funcionamento

A aplicação está estruturada e pronta para execução local:

```bash
cd league-manager
cp .env.example .env.local # Editar JWT_SECRET e credenciais do superadmin
npm install
npm run dev
```

Acessar `http://localhost:3000`. Login com credenciais do superadmin (padrão: `admin@leaguemanager.com` / `ChangeMe123!`).

## PARTE 2 — Módulo Administrativo Completo (Implementação Concluída)

### Funcionalidades concluídas

#### Schema expandido
- Novos campos em `leagues`: short_name, logo_url, city, state, country, contact_person, contact_phone, contact_email, responsible_user_id
- Novos campos em `teams`: short_name, shield_url, city, neighborhood, founded_year, president_name, responsible_name, phone, email, colors, notes, status
- Novos campos em `athletes`: sport_name, photo_url, birth_date, document, origin_city, phone, jersey_number, position, dominant_foot, status (retired)
- Nova tabela `staff`: dirigentes e comissão técnica com category, role, start_date, end_date, associação com equipe e liga
- Nova tabela `sport_configs`: configurações flexíveis por modalidade (JSON key-value)
- Nova tabela `league_sports`: associação N:N entre ligas e modalidades com custom_config
- Nova tabela `athlete_history`: histórico esportivo completo preservado após transferências
- Campo `last_login_at` em users para rastreamento de acesso
- Paginação genérica (`paginate()`) reutilizável em todas as APIs

#### API CRUD de Ligas (superadmin)
- `GET /api/leagues` — listagem paginada com filtros (search, status)
- `POST /api/leagues` — criação com associação de modalidades e admin responsável
- `GET /api/leagues/[id]` — detalhes com sports e admins associados
- `PATCH /api/leagues/[id]` — edição parcial com atualização de sports
- Validação: responsável deve ser admin_liga ativo
- Auditoria automática em todas as operações

#### API CRUD de Equipes (admin_liga)
- `GET /api/teams` — listagem paginada com filtros (search, status, league_id), escopada por liga
- `POST /api/teams` — criação com validação de liga ativa
- `GET /api/teams/[id]` — detalhes com atletas vinculados, staff e competições disputadas
- `PATCH /api/teams/[id]` — edição parcial com exclusão lógica (status archived)
- Isolamento: admin_liga só acessa equipes das suas ligas

#### API CRUD de Atletas (admin_liga)
- `GET /api/athletes` — listagem paginada com filtros (search, status, team_id, position, league_id)
- `POST /api/athletes` — criação com validação de duplicidade (documento OU nome+birth_date)
- `GET /api/athletes/[id]` — detalhes com histórico esportivo e transferências
- `PATCH /api/athletes/[id]` — edição com atualização automática de histórico quando muda de equipe
- Histórico: registro anterior fechado automaticamente, novo criado ao trocar team_id
- LGPD: dados pessoais (document, phone, birth_date) tratados como sensíveis

#### API CRUD de Staff (admin_liga)
- `GET /api/staff` — listagem paginada com filtros (search, category, status, team_id, league_id)
- `POST /api/staff` — criação com validação de role por categoria (dirigente vs comissão_técnica)
- `GET /api/staff/[id]` — detalhes
- `PATCH /api/staff/[id]` — edição com validação de role conforme categoria
- Roles dirigente: presidente, vice_presidente, diretor, coordenador, representante, responsavel_equipe
- Roles comissão: tecnico, auxiliar_tecnico, preparador_fisico, preparador_goleiros, fisioterapeuta, medico, analista_desempenho, outro

#### API CRUD de Modalidades (superadmin)
- `GET /api/sports` — listagem global
- `POST /api/sports` — criação (apenas superadmin)
- `GET /api/sports/[id]` — detalhes com configs e ligas associadas
- `PATCH /api/sports/[id]` — edição com upsert de configs (config_key/config_value)
- Configs padrão: players_per_team, max_substitutes, match_duration_minutes, halves, points_win/draw/loss, overtime_allowed, max_players_roster

#### Frontend completo
- Componentes UI reutilizáveis: StatusBadge, Modal, ConfirmDialog, Pagination, FilterBar, EmptyState, ToastContainer, FormField
- Página de Ligas (superadmin): tabela com busca/filtro/paginação, modal de criação/edição com associação de modalidades, toggle status
- Página de Equipes (admin_liga): seletor de liga, tabela completa, modal com todos os campos, toggle status
- Página de Atletas (admin_liga): seletor de liga, tabela com equipe/posição/camisa/status, modal com formulário completo incluindo pé dominante e seleção de equipe
- Página de Staff (admin_liga): filtro por categoria (dirigente/comissão), modal com seleção dinâmica de roles por categoria, período de atuação
- Página de Modalidades (superadmin): grid de cards, modal de criação, modal de edição com configs de regras, modal de detalhes

### Pendências (não implementadas na Parte 2)

1. **Gestão de Usuários completa**: API existe mas página frontend de gestão de usuários ainda não criada (listar/editar/suspender/reassign leagues)
2. **Permissões granulares por módulo**: campo `permissions` JSON existe em `league_users` mas UI para configurar permissões individuais não implementada
3. **Exportação de dados**: endpoints CSV/Excel não implementados
4. **Upload de arquivos**: fotos de atletas, escudos de equipes, logos de ligas (campo URL existe mas upload não)
5. **Recuperação de senha**: fluxo de reset password não implementado
6. **Competições e Partidas**: tabelas existem mas CRUD não implementado (será Parte 3)
7. **Transferências**: tabela existe mas fluxo de solicitação/aprovação não implementado (será Parte 3)
8. **Portal do Atleta**: visualização de perfil próprio, estatísticas pessoais (será Parte 3 ou 4)

### Estrutura atualizada do projeto

```
league-manager/src/
├── app/
│   ├── api/
│   │   ├── auth/login/route.ts
│   │   ├── users/route.ts              # CRUD usuários
│   │   ├── users/[id]/route.ts         # GET/PATCH/DELETE usuário
│   │   ├── dashboard/stats/route.ts    # Métricas por role
│   │   ├── leagues/route.ts            # GET/POST ligas
│   │   ├── leagues/[id]/route.ts       # GET/PATCH liga
│   │   ├── teams/route.ts              # GET/POST equipes
│   │   ├── teams/[id]/route.ts         # GET/PATCH equipe
│   │   ├── athletes/route.ts           # GET/POST atletas
│   │   ├── athletes/[id]/route.ts      # GET/PATCH atleta
│   │   ├── staff/route.ts              # GET/POST staff
│   │   ├── staff/[id]/route.ts         # GET/PATCH staff
│   │   └── sports/route.ts             # GET/POST modalidades
│   │   └── sports/[id]/route.ts        # GET/PATCH modalidade
│   ├── dashboard/
│   │   ├── layout.tsx                  # Sidebar + AuthContext
│   │   ├── superadmin/
│   │   │   ├── page.tsx                # Dashboard global
│   │   │   ├── leagues/page.tsx        # CRUD ligas
│   │   │   └── sports/page.tsx         # CRUD modalidades
│   │   └── liga/
│   │       ├── page.tsx                # Dashboard da liga
│   │       ├── teams/page.tsx          # CRUD equipes
│   │       ├── athletes/page.tsx       # CRUD atletas
│   │       └── staff/page.tsx          # CRUD staff
│   ├── login/page.tsx
│   ├── page.tsx                        # Landing page
│   ├── layout.tsx
│   └── globals.css
├── components/
│   └── ui.tsx                          # Componentes reutilizáveis
├── lib/
│   ├── db.ts                           # Schema + seed + helpers
│   └── auth.ts                         # JWT + bcrypt + user CRUD
└── middleware.ts                       # Proteção de rotas
```

## Tecnologias

Next.js 14 (App Router), TypeScript, Tailwind CSS, SQLite (better-sqlite3), JWT (jsonwebtoken), Bcrypt (bcryptjs), Zod (validação).

## Licença

MIT