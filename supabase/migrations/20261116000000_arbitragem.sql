-- PSICOSE — Arbitragem (D-59; armazenamento aprovado pelo proprietário em 16/11/2026: Supabase Postgres de staging).
-- Registros imutáveis: nenhuma linha pode ser alterada ou apagada, nem pelo servidor.
-- Jogadores não têm acesso (RLS sem políticas + revoke). Só o servidor (chave secreta) grava;
-- o administrador consulta e registra vereditos pelo painel do Supabase.

-- 1. Decisões do motor de infecção (uma linha por evento de cada tentativa).
create table public.match_decisions (
  match_id          uuid        not null,
  event_key         text        not null,              -- "<tentativa>:<evento>", único por partida
  room_code         text        not null,
  occurred_at       timestamptz not null,
  attempt_id        integer     not null,
  monster_rule      text        not null,
  event             text        not null check (event in ('abertura', 'sucesso', 'falha', 'anulada', 'classificacao')),
  monster_codename  text        not null,
  target_codename   text        not null,
  monster_user_id   uuid        not null,
  target_user_id    uuid        not null,
  trigger_message   jsonb,                              -- mensagem que provocou a decisão (null = prazo ou saída)
  context           jsonb       not null,               -- isca e detalhes da regra (só o necessário)
  layer             text        not null check (layer in ('regra', 'veto_local', 'ia', 'fallback')),
  classification    text,
  confidence        numeric,
  reason            text,
  model             text,
  decision          text check (decision in ('permitir', 'bloquear')),
  rules_version     text        not null,
  recorded_at       timestamptz not null default now(),
  primary key (match_id, event_key)
);
create index match_decisions_occurred_at on public.match_decisions (occurred_at);

-- 2. Pedidos de arbitragem dos jogadores (não mudam o resultado da partida).
create table public.arbitration_requests (
  id                  uuid        primary key,          -- gerado pelo servidor (reenvio idempotente)
  match_id            uuid        not null,
  attempt_id          integer     not null,
  requester_user_id   uuid        not null,
  requester_codename  text        not null,
  reason              text        not null check (char_length(reason) between 1 and 500),
  requested_at        timestamptz not null,
  recorded_at         timestamptz not null default now(),
  unique (match_id, attempt_id, requester_user_id)
);
create index arbitration_requests_match on public.arbitration_requests (match_id);

-- 3. Vereditos do administrador: só acrescentados; o mais recente vale; nada é sobrescrito.
create table public.arbitration_verdicts (
  id          uuid        primary key default gen_random_uuid(),
  request_id  uuid        not null references public.arbitration_requests (id),
  verdict     text        not null check (verdict in (
                'decisao_correta', 'erro_interpretacao_ia', 'erro_aplicacao_regra', 'regra_ambigua')),
  notes       text,
  decided_by  text        not null,                      -- nome de quem julgou (o painel roda como "postgres")
  decided_at  timestamptz not null default now()
);

-- Imutabilidade: bloqueia UPDATE, DELETE e TRUNCATE nas três tabelas.
create function public.psicose_registro_imutavel() returns trigger
  language plpgsql as $$ begin raise exception 'PSICOSE: registro de arbitragem é imutável'; end $$;

do $$
declare t text;
begin
  foreach t in array array['match_decisions', 'arbitration_requests', 'arbitration_verdicts'] loop
    execute format('create trigger %I before update or delete on public.%I for each row execute function public.psicose_registro_imutavel()', t || '_imutavel', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function public.psicose_registro_imutavel()', t || '_sem_truncate', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Consulta do administrador: pedido + decisões da tentativa + veredito mais recente.
create view public.arbitration_cases with (security_invoker = true) as
select
  r.id as request_id, r.match_id, r.attempt_id, r.requester_codename, r.reason, r.requested_at,
  (select jsonb_agg(to_jsonb(d) - 'monster_user_id' - 'target_user_id' order by d.occurred_at)
     from public.match_decisions d where d.match_id = r.match_id and d.attempt_id = r.attempt_id) as decisions,
  v.verdict, v.notes, v.decided_by, v.decided_at
from public.arbitration_requests r
left join lateral (
  select * from public.arbitration_verdicts x where x.request_id = r.id order by x.decided_at desc limit 1
) v on true;
revoke all on public.arbitration_cases from anon, authenticated;
