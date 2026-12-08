# Deploy de staging — arbitragem + Gemma (D-64)

Só **staging**. Nada aqui toca produção. Ordem obrigatória; cada passo diz quem executa.

Decisões: D-64 e D-65.

## 1. Banco (proprietário)

Supabase do PSICOSE de **staging** → **SQL Editor** → colar e rodar
`supabase/migrations/20261116000000_arbitragem.sql`.

Conferir: em **Table Editor** aparecem `match_decisions`, `arbitration_requests`, `arbitration_verdicts`.

## 2. Chave secreta + contas de teste (proprietário, no PowerShell — nunca no chat)

Supabase de staging → **Project Settings → API Keys → Secret keys** → copiar a chave `sb_secret_…`. Na raiz do projeto:

```
node --env-file=.env.staging-test apps/server/scripts/preparar-staging.mjs
```

O script pede a chave sem mostrá-la, confere a migração, cria/confirma as contas de `.env.staging-test` (hoje 20: `teste01` a `teste20@example.com`, senha `123456`) e cadastra
`SUPABASE_SECRET_KEY` no Worker de staging. Pode ser rodado de novo sem efeito duplicado.

## 3. Deploy do Worker (Claude, com autorização)

```
cd apps/server && npx wrangler deploy --env staging
```

Publica `psicose-server-staging` com: identificador da partida, registros de arbitragem, pedido de contestação,
5 Monstros de mensagem e o binding `AI` (Workers AI, só staging; Workers Free — acima de 10.000 neurons/dia a IA
falha e entra o fallback local, sem cobrança).

## 4. Validação real (Claude)

1. `.env.staging-test` (fora do git) já tem as 4 contas.
2. Em paralelo: `cd apps/server && npx wrangler tail --env staging --format pretty` (eventos `classificacao`, sem texto).
3. `node --env-file=.env.staging-test apps/server/scripts/integracao-staging.mjs` (≈ 5 neurons).
4. Proprietário confere no SQL Editor (o script imprime o `matchId`):

```sql
select event_key, layer, classification, confidence, decision, model from match_decisions
where match_id = '<matchId>' order by occurred_at;
select * from arbitration_cases where match_id = '<matchId>';
```

## 5. Segundo APK (Claude)

```
cd apps/mobile && npx eas-cli build -p android --profile preview --non-interactive --no-wait
```

O APK anterior não tem preferência, manuais nem vídeo: **reinstalar o novo**.

## Administrador: registrar um veredito

```sql
insert into arbitration_verdicts (request_id, verdict, notes, decided_by)
values ('<request_id>', 'decisao_correta', 'motivo', 'Seu nome');
-- verdict: decisao_correta | erro_interpretacao_ia | erro_aplicacao_regra | regra_ambigua
```

## Reverter (se algo falhar)

`cd apps/server && npx wrangler rollback --env staging` volta à versão anterior do Worker. As tabelas não precisam
ser apagadas (são só acrescentadas).

## Contas de teste e capacidade (17/11/2026)

- Só criar/atualizar as contas, sem mexer no Worker: `node --env-file=.env.staging-test apps/server/scripts/preparar-staging.mjs --so-contas`
  (idempotente: conta existente só tem a senha confirmada; nenhuma é duplicada).
- Teste real com 10 jogadores simultâneos (logins das 20 contas, 2 partidas + 2 na fila, isolamento do chat, 3ª partida):
  `node --env-file=.env.staging-test apps/server/scripts/capacidade-staging.mjs`
- Teste automatizado local equivalente: `apps/server/test/capacidade.test.ts` (roda no `npm test`).
