# PSICOSE — Arquitetura

> Dono: Agente 3 · Criado em 12/11/2026
> Stack aprovada em 12/11/2026 (D-20). Requisitos obrigatórios: D-21. Isolamento de integrações: D-22.

## Stack aprovada (D-20)

| Camada | Tecnologia |
|---|---|
| App (Android; iOS no futuro) | React Native + Expo + TypeScript |
| Servidor da partida | Cloudflare Workers + Durable Objects (1 sala = 1 Durable Object) |
| Salas e conexões | PartyServer (no servidor) · PartySocket (no app, com reconexão automática) |
| Autenticação | Supabase Auth. O Worker valida o JWT pelas chaves públicas (JWKS), sem chamada extra |
| Banco relacional | Supabase PostgreSQL (histórico entre partidas; ainda não usado na fase 1, P-07) |
| Erros | Sentry (app e Worker) |

```
 App Android (RN + Expo) ── login ──► Supabase Auth [projeto PSICOSE]
   │ WebSocket (PartySocket) com ?token=<JWT>
   ▼
 Worker ── valida o JWT, remove cabeçalhos forjados, injeta o id do usuário ──► Durable Object "sala <CÓDIGO>"
                                                    │ regras: packages/rules (TS puro)
                                                    │ estado + mensagens: armazenamento SQLite do DO
                                                    ▼
                                     Supabase Postgres (fases futuras)
```

## Estrutura do repositório

| Pasta | Conteúdo | Depende de |
|---|---|---|
| `packages/rules` | Regras e protocolo, em TypeScript puro e sem I/O | nada |
| `apps/server` | Worker + Durable Object da sala | `rules`, PartyServer, `jose` |
| `apps/mobile` | App Expo | `rules` (só os tipos do protocolo), PartySocket, supabase-js |

## Persistência e recuperação (D-21)

- Toda mudança de estado é **gravada no armazenamento do Durable Object antes** de ser transmitida.
  O *output gate* da Cloudflare segura as mensagens até a gravação ser confirmada.
- Ao acordar (após hibernação, deploy ou queda), a sala **recarrega o estado do armazenamento**. A memória serve só de cache.
- As mensagens ficam em chaves próprias, só de acréscimo (`msg:<seq>`). Não existe operação de apagar.
- **Reconexão:** quem já ocupa uma vaga volta para ela e recebe um *snapshot* completo, filtrado para o que pode ver.

## Eventos temporizados (D-21; ainda não usados na fase 1)

Quando a infecção, a recarga e o VHS forem implementados: fila de eventos **gravada** no armazenamento, com o alarm do
Durable Object programado para o próximo vencimento, e cada evento com um **id único**, marcado como processado
na mesma gravação que aplica o seu efeito (idempotência).

## Segurança

- O id do usuário vem **só** do JWT validado no Worker. Um cabeçalho com o mesmo nome enviado pelo cliente é descartado.
- O cliente só envia intenções. O servidor valida e devolve a cada jogador apenas o que ele pode ver
  (o próprio papel, codinomes, chat público, as próprias mensagens privadas).
- Nenhum id de conta, e-mail ou nome real de outro jogador é enviado ao app.

## Ambientes

| Ambiente | Servidor | Supabase |
|---|---|---|
| dev | `wrangler dev` local | projeto de desenvolvimento ou staging (PT-10) |
| staging | Worker `psicose-server-staging` — **publicado** (15/11/2026): `https://psicose-server-staging.kevin-hb-santos.workers.dev` | projeto `ymzdoczfythrqthlzkag` (confirmado pelo proprietário como exclusivo do PSICOSE) |
| produção | Worker `psicose-server` | projeto `psicose-prod` (a criar, PT-10) |

Segredos ficam em `.dev.vars` ou `.env` locais (fora do controle de versão) e em `wrangler secret` na nuvem. Nunca em código.

## Como rodar (fase 1)

| Ação | Comando (na raiz) |
|---|---|
| Instalar | `npm install` (os scripts de instalação de `esbuild` e `workerd` estão aprovados em `allowScripts`) |
| Testes (regras + servidor no runtime `workerd`, sem rede) | `npm test` |
| Tipos | `npm run typecheck` |
| Servidor local | `apps/server/.dev.vars` (ver `.dev.vars.example`) → `npm run dev --workspace apps/server` |
| App | `apps/mobile/.env` (ver `.env.example`) → `npm run android --workspace apps/mobile` |

Protocolo WebSocket: `/parties/room/<CÓDIGO>?token=<JWT>`. Criar sala: `POST /rooms` com `Authorization: Bearer <JWT>`.
Tipos e códigos de fechamento em `packages/rules/src/protocol.ts`.

## Requisitos aprovados do beta (D-02 a D-10)

- App **Android** para exatamente 4 jogadores. A arquitetura precisa permitir iOS no produto final.
- Backend hospedado na internet, com comunicação em tempo real.
- Autenticação. Salas privadas por convite ou código. Sem matchmaking público.
- Mecânicas críticas validadas no servidor.
- Ambientes de teste e produção separados.
- Reinício de partidas e registro de erros.
- Base reaproveitável no produto final.

## Direção aprovada (D-17, D-18, D-19)

Jogo **só de chat e interface**, sem mapa, movimentação ou exploração de cenário.
A prioridade é um **app Android convencional** com **comunicação em tempo real** e **servidor autoritativo**.
Engine de jogos 3D descartada (R-01).

Foco técnico do beta:

- Interface da partida e painéis dos jogadores.
- Chat público e mensagens privadas.
- Eventos e notificações em tempo real.
- Infecção e temporizadores.
- Revólver, autorizações e disparos.
- Jornal VHS e interrupções.
- Estados da partida controlados pelo servidor.

**Voz (D-19):** fica fora do beta, e a comunicação é só por texto. **Não** implementar nem configurar infraestrutura de áudio.
A arquitetura deve apenas **não impedir** a inclusão futura de voz. Exemplo: as regras de autorização e intervalo de fala
podem ser adicionadas ao servidor depois, sem reescrever o modelo de partida.

## Requisitos que decorrem das regras aprovadas (`GDD.md`)

| Regra | Exigência técnica |
|---|---|
| Papéis e infecções ocultos | O estado oculto fica só no servidor. Cada cliente recebe apenas o que pode ver |
| Infecção: janela de ~35 s, recarga de 60 s, aviso à vítima após 2 min | Temporizadores controlados pelo servidor |
| Validação da expressão no chat público ou no PV com o Monstro | O servidor precisa ver as mensagens desses canais e saber em qual canal cada uma foi enviada |
| Infecção real × informação à vítima × simulação | Três estados distintos no modelo de dados |
| Mensagens que não podem ser apagadas | Histórico imutável durante a partida |
| Revólver: autorização por disparo, alvo escolhido pelo portador, Monstro não dispara | Fluxo validado no servidor, sem expor o papel |
| Notificação pública ao pegar o revólver | Eventos enviados a todos em tempo real |
| Anonimato até o fim | Separar a identidade real do codinome e não enviar dados reais durante a partida |
| Voz: pedido autorizado, no máximo 1 min, intervalo global de 5 min | **Fora do beta (D-19).** No futuro: controle do turno de voz no servidor |
| Jornal VHS | Evento de interrupção disparado pelo servidor |

## Pendências que bloqueiam a arquitetura

- **L-10:** fases/turnos × contínuo → modelo de estados e temporizadores.
- **PGD-12** (desconexão e reconexão) → afeta o modelo de estado e a persistência.

## Financeiro e afiliados (D-41, D-42) — fase F0 concluída

- `packages/finance` (TS puro, testado): demonstrativo da venda, comissão de 50% do líquido, situações (pendente, liberada, paga, estornada), ciclo de sábado (corte sexta 23:59 Brasília), atribuição vitalícia (uma vez, sem autoindicação) e código de indicação.
- O site usa uma cópia compilada (`npm run build:web --workspace packages/finance` → `apps/web/public/js/lib/finance.js`). Regenerar sempre que a regra mudar.
- Telas em demonstração: área do afiliado (`#/afiliado`, com **campanhas** e **pedidos de cupom**, D-60), convite (`#/r/CODIGO` ou `#/r/CODIGO/campanha`) e painéis "Pagamentos de Afiliados" e "Cupons" (o administrador aprova, ajusta, cria e desativa). Os dados são fictícios e ficam no navegador.
- Caminho para a versão real e decisões pendentes: `SITE_VERSAO_REAL.md`.
- Próximas fases (F1 a F7) dependem do Supabase do PSICOSE (PT-10) e do meio de pagamento (PT-09). Na versão real, os valores são calculados só no servidor.
- Decisões pendentes: carência antes de liberar (provisório: 7 dias), impostos como dedução, estorno de comissão já paga, forma de pagamento (PIX?), regras fiscais dos afiliados e arredondamento (provisório: meio centavo para cima).

## Arbitragem (D-59, D-64)

- **Identificador da partida:** `matchId` (UUID) criado no início; aparece para os jogadores como "Partida nº".
- **Registro:** cada decisão de infecção (abertura, sucesso, falha, anulada) e cada mensagem analisada (`classificacao`:
  veto local, IA ou fallback, com rótulo, confiança, motivo e modelo) vira um registro com `RULES_VERSION`
  (`packages/rules/src/audit.ts`). Ele é gravado na **mesma escrita atômica** do estado da sala (fila `out:` no Durable
  Object) e enviado ao Supabase (`apps/server/src/audit.ts`); se o envio falhar, fica na fila e o alarm reenvia a cada
  60 s. O reenvio é idempotente.
- **Banco:** `supabase/migrations/20261116000000_arbitragem.sql` cria `match_decisions`, `arbitration_requests`,
  `arbitration_verdicts` e a visão `arbitration_cases`. Triggers bloqueiam UPDATE, DELETE e TRUNCATE; RLS sem
  políticas e `revoke` deixam `anon` e `authenticated` sem acesso. Só o Worker grava (secret `SUPABASE_SECRET_KEY`).
- **Jogador:** depois do fim, o app lista as decisões da partida (sem dados da IA) e envia um pedido por decisão
  (`{t:"contest"}`); o pedido não muda o resultado.
- **Administrador (v1):** consulta `arbitration_cases` e registra vereditos em `arbitration_verdicts` pelo painel do
  Supabase. Tela no site: depois.

## Matchmaking (D-66)

- `apps/server/src/matchmaker.ts`: Durable Object único (`/parties/matchmaker/global?token=…&pref=…`). Cada conexão aberta
  é um jogador disponível; uma por conta (a nova substitui a antiga). Com 4 na fila, marca o grupo antes de qualquer
  `await` (sem grupos duplicados), cria a sala por RPC (`Room.initMatch`) e manda `{t:"matched", code}`. Guarda a sala de
  cada jogador (`a:<userId>`); se `Room.holds(userId)` ainda for verdadeiro, devolve a mesma sala em vez de entrar na fila.
- Sala do matchmaking (`createMatchRoom`): 4 vagas reservadas, preferências, `formingUntil` = agora + 30 s. Começa quando
  os 4 estão conectados; prazo vencido ou "Cancelar" → `cancelled` e fechamento `partida_cancelada` (4013): o app volta
  para a fila sozinho. Busca expira em 10 min (`fila_expirada`, 4014).
- `POST /rooms` (salas por código) só existe com `ENVIRONMENT=development` (testes automatizados).

## Contador e espectador (D-72)

- `apps/server/src/presence.ts`: Durable Object único (`/parties/presence/global?token=…`, hibernável). Online = contas
  distintas conectadas (o app conecta enquanto está em primeiro plano). Jogando = soma informada pelas salas
  (`Presence.setMatch` quando a fase entra ou sai de `partida`). Público: `GET /stats` → `{online, playing}` (CORS aberto).
- `POST /spectate` (Bearer): confere o acesso (`entitlement.ts`: item `espectador` em `inventario`, sem prazo ou com
  `expira_em` futuro; sem Supabase só libera em `development`), sorteia uma partida viva que não seja a do usuário.
- Sala: `?watch=1` passa pela mesma checagem no Worker, que injeta `x-psicose-espectador` (valor do cliente descartado).
  O espectador não entra nas vagas, não envia nada, não recebe `msg` em tempo real; recebe `{t:"watch"}` com
  `spectatorView` (`packages/rules/src/spectator.ts`): tudo com **3 min de atraso**, reenviado pelo alarm
  (`nextSpectatorWake`). Os jogadores recebem `snapshot.spectators` (👁).


## Segurança (D-74)

- **Identidade:** só o servidor decide quem é o usuário (JWT do Supabase, ES256, emissor e público conferidos). Cabeçalhos internos (`x-psicose-user`, `x-psicose-espectador`) são sempre sobrescritos ou apagados no Worker.
- **Limites:** `LIMITE_IP` (120/min) antes de qualquer verificação cara; `LIMITE_USUARIO` (30/min) em `/spectate` e na conexão. Antiflood da sala: `FLOOD_MAX` mensagens por `FLOOD_JANELA_MS` por conexão. Testes: `apps/server/test/seguranca.test.ts`.
- **Logs:** `invocation_logs: false` porque o WebSocket leva o JWT em `?token=` (o navegador não envia cabeçalho no WebSocket). Os `console.log` do código nunca incluem token nem texto de chat.
- **Site:** `apps/web/public/_headers` (CSP sem `unsafe-inline` para scripts; estilos inline permitidos porque a interface usa atributos `style`). Ao incluir uma origem nova (Supabase, pagamentos), atualizar `connect-src`/`script-src`.
- **Banco:** RLS em todas as tabelas; jogadores só leem o que é próprio; inventário e arbitragem só pelo servidor (chave secreta, `wrangler secret`).

## Atualizações pelo ar (EAS Update, 20/11/2026)

- `expo-updates` instalado; canal `preview` no `eas.json`; `runtimeVersion` = versão do app (`appVersion`).
- Vale a partir do **próximo APK** (cota gratuita da Expo esgotada até 01/12/2026). Os APKs antigos não recebem atualizações.
- Mudanças só de JS/telas/imagens: `cd apps/mobile && npx eas-cli update --channel preview --message "<o que mudou>"`, **com as mesmas variáveis `EXPO_PUBLIC_*` do perfil `preview`** (o `eas update` não lê o `env` do perfil de build).
- Mudança nativa (biblioteca nova com código nativo, permissão, ícone) exige APK novo e aumentar `version` no `app.json`.

## Integração site ↔ app (D-80, 27/11/2026)

| Dado | Onde vive | Site | App | Servidor da partida |
|---|---|---|---|---|
| Conta e login | Supabase Auth | `js/conta.js` (lê/grava) | `LoginScreen` | valida o JWT |
| Aparência e skin equipada | `perfil_visual` | escolhe a aparência | equipa skin | lê (chave do servidor) |
| Itens possuídos | `inventario` (só o servidor grava) | lê | lê | lê (espectador) |
| Partidas, chat, regras | Durable Object `Room` | — (jogo web: futuro, sem mudar o servidor) | joga | autoridade |
| Compras, Monstros desbloqueados, documentos, afiliados, admin | `localStorage` do site (**demonstração**) | — | — | — |
| XP, nível, histórico, ranking, amigos | não existem (PGD-11 pendente) | — | — | — |

- Partida mista navegador + app: o protocolo não depende da plataforma (WebSocket com `?token=`); caminho previsto: versão web do próprio app (Expo web) em `/jogar`.
- Uma conta conectada em dois aparelhos: a conexão nova substitui a antiga (`substituida`, `fila_substituida`).
- Teste real: `node --env-file=.env.staging-test apps/server/scripts/sincronia-staging.mjs`.

## Futuro 3D (D-81) — não implementar agora

Pontos de encaixe já existentes, para quando os arquivos chegarem: `inventario` (novos `tipo`), `perfil_visual` (o que está equipado), `fetchVisual` no servidor (o app nunca informa a própria aparência), imagens de skins servidas pelo site (`/img/skins`), compras só no site (D-61). Nada disso muda até a entrega.
