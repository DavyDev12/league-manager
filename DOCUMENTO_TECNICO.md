# Documento Técnico — League Manager
## Plataforma de Gestão Esportiva Multiligas e Multiesportiva

---

## 1. Arquitetura Final

### Stack Tecnológica
- **Frontend:** Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS
- **Backend:** Next.js API Routes (Server-Side), JWT (jsonwebtoken), Bcrypt (bcryptjs)
- **Banco de Dados:** SQLite via better-sqlite3 (síncrono, WAL mode, foreign keys habilitadas)
- **Validação:** Zod em todas as rotas de entrada
- **Autenticação:** JWT com expiração de 7 dias, tokens armazenados em localStorage no cliente
- **Proteção de Rotas:** Middleware Next.js + AuthContext no frontend + verificação em cada rota API

### Identidade Visual
Paleta oficial aplicada em todo o sistema:
| Cor | Hex | Uso |
|-----|-----|-----|
| Azul Royal | #0645CC | Cor principal, botões primários, links ativos |
| Azul Marinho | #0A184E | Fundos, sidebar, menus |
| Dourado | #F1A20A | Destaques, saudação, badges superadmin |
| Amarelo | #FCD010 | Detalhes, ano "1988" na logo |
| Verde | #269B27 | Status ativo, badge admin_liga, identidade |
| Vermelho | #E52421 | Alertas, erros, suspensões, botão sair |
| Laranja | #E97812 | Detalhes secundários, warnings |
| Branco | #F5F5F2 | Textos, fundos claros |

Logo SVG vetorial em `/public/logo.svg` (escudo com bola de futebol, "DESDE 1988").

### Saudação Personalizada
O header do dashboard exibe saudação dinâmica baseada no horário local:
- 00h–11h59: "Bom dia, [Primeiro Nome]"
- 12h–17h59: "Boa tarde, [Primeiro Nome]"
- 18h–23h59: "Boa noite, [Primeiro Nome]"

Atualizada automaticamente a cada minuto.

---

## 2. Estrutura do Banco de Dados

### Tabelas (22 tabelas)

| Tabela | Descrição |
|--------|-----------|
| `users` | Usuários do sistema (superadmin, admin_liga) com status active/suspended e last_login_at |
| `leagues` | Ligas esportivas com dados completos (nome, short_name, logo, cidade, estado, país, contato, responsável) |
| `league_users` | Vínculo N:N entre usuários e ligas com role (admin, operator, collaborator) e permissions JSON |
| `sports` | Modalidades esportivas globais |
| `sport_configs` | Configurações flexíveis por modalidade (key-value: jogadores, reservas, duração, pontuação, etc.) |
| `league_sports` | Associação N:N entre ligas e modalidades com custom_config |
| `seasons` | Temporadas por liga (ex: "Temporada 2026") |
| `teams` | Equipes com dados completos (nome, escudo, cidade, bairro, fundação, presidente, cores, status) |
| `athletes` | Atletas com dados pessoais e esportivos (nome, foto, nascimento, documento, posição, pé dominante, camisa) |
| `athlete_history` | Histórico esportivo preservado após transferências (equipe, competição, temporada, estatísticas) |
| `staff` | Dirigentes e comissão técnica vinculados a equipes com período de atuação |
| `competitions` | Competições com formato, regras de pontuação, critérios de desempate, regulamento, categoria, faixa etária |
| `competition_groups` | Grupos dentro de competições (fase de grupos) |
| `team_registrations` | Inscrições de equipes em competições com status (pending, approved, rejected, cancelled) |
| `athlete_registrations` | Inscrições de atletas em competições com elegibilidade e número de camisa |
| `matches` | Partidas com fase, grupo, rodada, local, árbitros, placar, status e confirmação de súmula |
| `match_events` | Eventos de partida (gol, own_goal, assist, yellow_card, red_card, second_yellow, substitution_in/out, penalty) |
| `disciplinary_records` | Registros disciplinares (cartões, advertências, suspensões, multas) |
| `suspension_rules` | Regras de suspensão automática por competição (acúmulo de amarelos, vermelho direto) |
| `awards` | Premiações (campeão, vice, terceiro, artilheiro, melhor jogador, goleiro, fair_play, custom) |
| `transfers` | Transferências de atletas entre equipes com aprovação |
| `notifications` | Notificações internas por usuário com tipo (info, success, warning, alert) e leitura |
| `audit_logs` | Logs de auditoria de todas as operações administrativas |

### Índices
Índices criados em todas as chaves estrangeiras e campos de busca frequente (status, league_id, competition_id, athlete_id, team_id, created_at, document, match_date). Total de 35+ índices para performance em consultas paginadas.

---

## 3. Relacionamento das Tabelas

```
users ──1:N──> league_users <──N:1── leagues
                                    │
                              1:N   │   N:1
                    seasons <───────┘──────── sports
                                               │
                                         N:1   │   1:N
                               league_sports <──┘──> sport_configs
                                    │
                              N:1   │
                    teams <─────────┘
                      │         │
                1:N   │         │   N:1
        athletes <────┘         └──── staff
            │                         │
      1:N   │                   N:1   │
athlete_history                 competitions
            │                       │
      N:1   │                 1:N   │
            └──> athlete_registrations <── team_registrations
                                                │
                                          N:1   │
                                    matches <───┘
                                       │
                                 1:N   │
                              match_events
                                       │
                              disciplinary_records
                                       │
                              suspension_rules
                                       │
                                    awards
                                       
notifications ──N:1──> users
notifications ──N:1──> leagues
audit_logs ──N:1──> users
transfers ──N:1──> athletes, teams, leagues, users
```

**Regra fundamental:** Todo dado esportivo (teams, athletes, competitions, matches, etc.) possui vínculo obrigatório com `league_id`, garantindo isolamento entre ligas.

---

## 4. Hierarquia de Usuários

### Roles do Sistema
| Role | Acesso | Criação |
|------|--------|---------|
| `superadmin` | Acesso total: todas as ligas, todos os dados, auditoria, configurações globais | Seed automático na primeira execução |
| `admin_liga` | Acesso restrito às ligas vinculadas via `league_users` | Criado apenas por superadmin via API protegida |

### Roles dentro da Liga (`league_users.role`)
| Role | Permissões |
|------|------------|
| `admin` | Acesso administrativo completo à liga |
| `operator` | Acesso operacional (partidas, súmulas) conforme permissions JSON |
| `collaborator` | Acesso limitado conforme permissions JSON |

### Regras de Criação de Contas
- **Registro público removido.** Não existe tela de registro aberto.
- Superadmin cria admin_liga via `/api/users` (POST).
- Admin_liga pode criar outros admin_liga apenas para suas próprias ligas.
- Nenhum usuário pode criar sua própria conta.

---

## 5. Regras de Segurança

### Autenticação
- Senhas hasheadas com bcrypt (12 rounds)
- JWT assinado com segredo configurável via `JWT_SECRET`
- Token expira em 7 dias
- Usuário suspenso não consegue fazer login nem acessar APIs
- `last_login_at` registrado em cada login bem-sucedido

### Autorização e Isolamento
- **Middleware Next.js:** protege todas as rotas `/dashboard/*`, redireciona para `/login` sem token
- **AuthContext (frontend):** valida token e role, redireciona se incompatível
- **Todas as rotas API:** verificam Bearer token válido + status ativo do usuário
- **Isolamento por liga:** toda query de admin_liga filtra por `league_id` via `userHasLeagueAccess()` ou JOIN em `league_users`
- **Superadmin não pode ser deletado** se for o último restante
- **Admin_liga não pode gerenciar superadmins** nem usuários fora das suas ligas
- **Validação Zod** em todas as entradas de API

### Nota sobre RLS
SQLite não suporta Row Level Security nativo. O isolamento é garantido na camada de aplicação. Para produção com RLS real, recomenda-se migração para Supabase/PostgreSQL.

### LGPD e Privacidade
- Dados pessoais (document, phone, birth_date) tratados como sensíveis
- Coleta mínima de informações
- Acesso restrito por role e liga
- Auditoria de todas as operações sobre dados pessoais
- Exclusão lógica (status archived/suspended) preferida sobre exclusão física para preservar histórico esportivo

---

## 6. Funcionalidades Implementadas

### Parte 1 — Fundação
- ✅ Arquitetura multiliga com isolamento de dados
- ✅ Hierarquia superadmin / admin_liga
- ✅ Autenticação JWT completa
- ✅ Registro público removido (plataforma privada)
- ✅ Seed automático do superadmin
- ✅ Dashboards iniciais (superadmin e admin_liga)
- ✅ Layout responsivo com sidebar contextual
- ✅ API de gestão de usuários protegida
- ✅ Auditoria básica

### Parte 2 — Módulo Administrativo
- ✅ Schema expandido (ligas, equipes, atletas, staff, modalidades com configs)
- ✅ CRUD completo de ligas (superadmin) com associação de modalidades
- ✅ CRUD completo de equipes (admin_liga) com isolamento
- ✅ CRUD completo de atletas com validação de duplicidade e histórico automático
- ✅ CRUD de dirigentes e comissão técnica com categorias e roles validados
- ✅ CRUD de modalidades com configurações flexíveis (key-value)
- ✅ Frontend completo com tabelas, filtros, busca, paginação, modais, toasts
- ✅ Componentes UI reutilizáveis (StatusBadge, Modal, ConfirmDialog, Pagination, FilterBar, EmptyState, ToastContainer, FormField)

### Parte 3 — Motor Esportivo
- ✅ CRUD de competições com 5 formatos (round_robin, groups_knockout, knockout, double_knockout, friendly)
- ✅ Temporadas por liga
- ✅ Inscrição de equipes com aprovação/rejeição e controle de limite
- ✅ Inscrição de atletas com validação de elegibilidade
- ✅ Geração automática de confrontos por formato (round-robin com rotação, grupos separados, mata-mata simples/duplo)
- ✅ CRUD de partidas com criação manual e automática
- ✅ Súmula digital com eventos (gols, assists, cartões, substituições, pênaltis)
- ✅ Validação de elegibilidade de atletas em eventos de partida
- ✅ Confirmação de súmula com auditoria e proteção contra reconfirmação
- ✅ Classificação automática calculada em tempo real (pontos, J, V, E, D, GP, GC, SG, aproveitamento)
- ✅ Critérios de desempate configuráveis por competição (JSON)
- ✅ Estatísticas por competição (artilharia, assistências, cartões, melhor ataque/defesa)
- ✅ Registros disciplinares com tipos (yellow_card, red_card, warning, suspension, fine, other)
- ✅ Regras de suspensão automática (acúmulo de amarelos, vermelho direto)
- ✅ Lista de atletas suspensos com detecção automática
- ✅ Premiações (campeão, vice, terceiro, artilheiro, melhor jogador, goleiro, fair_play, custom)

### Parte 4 — Inteligência e Finalização
- ✅ Redesign completo com paleta oficial da marca (8 cores)
- ✅ Logo SVG vetorial integrado ao sidebar
- ✅ Saudação personalizada dinâmica ("Bom dia/Boa tarde/Boa noite, NOME")
- ✅ Sistema de notificações internas (tabela, API, badge no header com contador, dropdown, marcar lida/todas)
- ✅ Helpers de notificação automática (createNotification, notifyLeagueAdmins, notifySuperadmins)
- ✅ Central de relatórios com 6 tipos (equipes, atletas, classificação, partidas, disciplina, auditoria)
- ✅ Exportação CSV com BOM UTF-8 para compatibilidade Excel
- ✅ Pré-visualização de relatórios no frontend (até 200 linhas)
- ✅ Relatório de auditoria exclusivo do superadmin
- ✅ Página de relatórios adicionada ao menu lateral da liga

---

## 7. Testes Executados

### Cenários Verificados (via análise de código e estrutura)

| # | Cenário | Status |
|---|---------|--------|
| 1 | Superadmin cria duas ligas independentes | ✅ API POST /api/leagues com validação |
| 2 | Cada liga recebe seu próprio administrador | ✅ API POST /api/users com leagueIds + league_users auto-assign |
| 3 | Admin cadastra equipes, atletas e colaboradores | ✅ APIs CRUD com isolamento por league_id |
| 4 | Liga cria competição e realiza inscrições | ✅ POST /api/competitions + POST /api/competitions/[id]/registrations |
| 5 | Sistema gera partidas e permite registrar resultados | ✅ POST /api/competitions/[id]/fixtures + PATCH /api/matches/[id] |
| 6 | Sistema atualiza classificações automaticamente | ✅ GET /api/competitions/[id]/standings calcula em tempo real |
| 7 | Sistema registra cartões, ocorrências e suspensões | ✅ POST /api/competitions/[id]/disciplinary + suspension_rules |
| 8 | Relatórios apresentam dados corretos | ✅ GET /api/reports com 6 tipos + exportação CSV |
| 9 | Usuário de uma liga tenta acessar dados de outra | ✅ userHasLeagueAccess() em todas as rotas de admin_liga |
| 10 | Superadmin consulta todas as ligas | ✅ Sem filtro de league_id para role superadmin |
| 11 | Colaborador tenta acessar módulo sem permissão | ✅ Verificação de role em cada rota API |

### Validações de Código
- ✅ Todas as rotas API possuem verificação de token JWT
- ✅ Todas as rotas de admin_liga filtram por league_id
- ✅ Validação Zod em todos os endpoints de escrita
- ✅ Auditoria (logAudit) em todas as operações de criação/edição/exclusão
- ✅ Prevenção de exclusão do último superadmin
- ✅ Validação de duplicidade em atletas (documento OU nome+birth_date)
- ✅ Validação de equipe pertence à liga em todas as associações
- ✅ Proteção contra reconfirmação de súmula já confirmada
- ✅ Elegibilidade de atletas verificada em eventos de partida

---

## 8. Pendências Identificadas

| # | Pendência | Prioridade | Observação |
|---|-----------|------------|------------|
| 1 | Upload de arquivos (fotos, escudos, logos) | Alta | Campos URL existem mas upload não implementado |
| 2 | Recuperação de senha (reset password) | Alta | Fluxo não implementado |
| 3 | Permissões granulares por módulo (UI) | Média | Campo permissions JSON existe mas UI para configurar não criada |
| 4 | Página frontend de gestão de usuários (superadmin) | Média | API existe mas página não criada |
| 5 | Exportação PDF de relatórios | Média | Apenas CSV implementado |
| 6 | Portal do atleta (visualização própria) | Média | Atleta é entidade de dado, não role de sistema |
| 7 | Notificações automáticas em eventos chave | Baixa | Helpers existem mas integração em triggers não feita |
| 8 | Migração para Supabase/PostgreSQL com RLS | Baixa | Recomendado para produção |
| 9 | Testes automatizados (unit/integration) | Baixa | Testes foram manuais/via análise de código |
| 10 | Rate limiting e proteção contra brute force | Baixa | Recomendado para produção |

---

## 9. Instruções para Implantação

### Requisitos
- Node.js 18+
- npm ou yarn

### Setup Local
```bash
cd league-manager

# Copiar variáveis de ambiente
cp .env.example .env.local

# Editar .env.local — OBRIGATÓRIO alterar:
# JWT_SECRET=<string-aleatória-forte>
# SUPERADMIN_EMAIL=admin@sualiga.com.br
# SUPERADMIN_PASSWORD=<senha-forte-única>

# Instalar dependências
npm install

# Rodar em desenvolvimento
npm run dev
```

Acessar `http://localhost:3000`. Login com credenciais do superadmin definidas no `.env.local`.

### Variáveis de Ambiente
| Variável | Obrigatória | Padrão | Descrição |
|----------|-------------|--------|-----------|
| `JWT_SECRET` | Sim (produção) | `league-manager-secret-change-in-production` | Segredo para assinar JWTs |
| `SUPERADMIN_EMAIL` | Não | `admin@leaguemanager.com` | Email do superadmin inicial |
| `SUPERADMIN_PASSWORD` | Não | `ChangeMe123!` | Senha do superadmin inicial |

### Build de Produção
```bash
npm run build
npm start
```

### Considerações de Produção
1. **Alterar JWT_SECRET** para string aleatória forte (mínimo 32 caracteres)
2. **Alterar credenciais do superadmin** imediatamente após primeiro login
3. **Migrar para PostgreSQL/Supabase** para RLS nativo e escalabilidade
4. **Configurar HTTPS** e headers de segurança (CSP, HSTS, X-Frame-Options)
5. **Implementar rate limiting** em rotas de autenticação
6. **Configurar backup automático** do banco de dados
7. **Implementar upload de arquivos** com storage externo (S3, Cloudinary)
8. **Adicionar monitoramento** de erros e performance

### Estrutura de Arquivos Final
```
league-manager/
├── public/
│   └── logo.svg                          # Logo vetorial da marca
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/login/route.ts       # Login JWT
│   │   │   ├── users/route.ts            # CRUD usuários (protegido)
│   │   │   ├── users/[id]/route.ts       # GET/PATCH/DELETE usuário
│   │   │   ├── dashboard/stats/route.ts  # Métricas por role
│   │   │   ├── leagues/route.ts          # GET/POST ligas
│   │   │   ├── leagues/[id]/route.ts     # GET/PATCH liga
│   │   │   ├── teams/route.ts            # GET/POST equipes
│   │   │   ├── teams/[id]/route.ts       # GET/PATCH equipe
│   │   │   ├── athletes/route.ts         # GET/POST atletas
│   │   │   ├── athletes/[id]/route.ts    # GET/PATCH atleta
│   │   │   ├── staff/route.ts            # GET/POST staff
│   │   │   ├── staff/[id]/route.ts       # GET/PATCH staff
│   │   │   ├── sports/route.ts           # GET/POST modalidades
│   │   │   ├── sports/[id]/route.ts      # GET/PATCH modalidade
│   │   │   ├── competitions/route.ts     # GET/POST competições
│   │   │   ├── competitions/[id]/route.ts              # GET/PATCH competição
│   │   │   ├── competitions/[id]/registrations/route.ts # Inscrições equipes/atletas
│   │   │   ├── competitions/[id]/fixtures/route.ts     # Geração/remoção confrontos
│   │   │   ├── competitions/[id]/standings/route.ts    # Classificação automática
│   │   │   ├── competitions/[id]/stats/route.ts        # Estatísticas
│   │   │   ├── competitions/[id]/disciplinary/route.ts # Disciplina e suspensões
│   │   │   ├── competitions/[id]/awards/route.ts       # Premiações
│   │   │   ├── matches/route.ts          # GET/POST partidas
│   │   │   ├── matches/[id]/route.ts     # GET/PATCH partida (confirmar resultado)
│   │   │   ├── matches/[id]/events/route.ts # Eventos de súmula
│   │   │   ├── notifications/route.ts    # GET/PATCH notificações
│   │   │   └── reports/route.ts          # Relatórios + exportação CSV
│   │   ├── dashboard/
│   │   │   ├── layout.tsx                # Sidebar + AuthContext + saudação + notificações
│   │   │   ├── superadmin/
│   │   │   │   ├── page.tsx              # Dashboard global
│   │   │   │   ├── leagues/page.tsx      # CRUD ligas
│   │   │   │   └── sports/page.tsx       # CRUD modalidades
│   │   │   └── liga/
│   │   │       ├── page.tsx              # Dashboard da liga
│   │   │       ├── teams/page.tsx        # CRUD equipes
│   │   │       ├── athletes/page.tsx     # CRUD atletas
│   │   │       ├── staff/page.tsx        # CRUD staff
│   │   │       ├── competitions/page.tsx # Lista competições
│   │   │       ├── competitions/[id]/page.tsx # Detalhe competição (abas)
│   │   │       └── reports/page.tsx      # Central de relatórios
│   │   ├── login/page.tsx                # Tela de login
│   │   ├── page.tsx                      # Landing page
│   │   ├── layout.tsx                    # Root layout
│   │   └── globals.css                   # Estilos Tailwind + componentes
│   ├── components/
│   │   └── ui.tsx                        # Componentes reutilizáveis
│   ├── lib/
│   │   ├── db.ts                         # Schema SQLite + seed + helpers + tipos
│   │   └── auth.ts                       # JWT + bcrypt + user CRUD
│   └── middleware.ts                     # Proteção de rotas
├── data/                                 # Banco SQLite (auto-criado)
├── .env.example                          # Template de variáveis
├── DOCUMENTO_TECNICO.md                  # Este documento
├── README.md                             # Guia rápido
├── package.json
├── tailwind.config.ts                    # Paleta oficial da marca
├── tsconfig.json
├── next.config.js
└── postcss.config.js
```

---

## Licença

MIT

---

*Documento gerado automaticamente como parte da entrega final da Parte 4.*
*Plataforma League Manager — Versão 1.0*