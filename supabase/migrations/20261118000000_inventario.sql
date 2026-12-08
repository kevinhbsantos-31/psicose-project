-- PSICOSE — Inventário único e perfil visual (PROGRESSAO.md §1, §2 e §7; D-45, D-61).
-- PREPARADA, NÃO APLICADA: aplicar só no staging, com autorização do proprietário, junto com o login real do site (PT-10).
-- Vendas só no site (D-61): o servidor do site grava no inventário depois do pagamento confirmado; o app só lê.

-- 1. Tudo o que o jogador possui (Monstros, skins, documentos e itens). Concessão idempotente pela chave primária.
create table public.inventario (
  user_id     uuid        not null references auth.users (id) on delete cascade,
  tipo        text        not null check (tipo in ('monstro', 'skin', 'roupa', 'documento', 'item')), -- roupa: peças do guarda-roupa (D-73); as gratuitas não precisam de linha
  item_id     text        not null check (char_length(item_id) between 1 and 64),
  origem      text        not null check (origem in ('inicial', 'compra', 'evento', 'nivel', 'afiliado')),
  origem_ref  text,                                     -- compraId, eventoId ou nível
  obtido_em   timestamptz not null default now(),
  -- D-72: itens com prazo (passe de espectador de 30 dias; renovar = estender). null = permanente (ex.: afiliados).
  expira_em   timestamptz,
  primary key (user_id, tipo, item_id)
);

-- 2. Aparência-base gratuita (uma das 4 do tipo escolhido) e skin equipada.
create table public.perfil_visual (
  user_id        uuid        primary key references auth.users (id) on delete cascade,
  aparencia      text        not null check (aparencia in ('m1', 'm2', 'm3', 'm4', 'f1', 'f2', 'f3', 'f4')),
  skin_equipada  text,                                  -- null = só a aparência-base
  atualizado_em  timestamptz not null default now()
);

alter table public.inventario enable row level security;
alter table public.perfil_visual enable row level security;
revoke all on public.inventario, public.perfil_visual from anon;
revoke insert, update, delete on public.inventario from authenticated; -- só o servidor (chave secreta) concede itens
-- D-74: campos que o jogador pode gravar, um a um. user_id e atualizado_em nunca vêm do cliente em UPDATE.
revoke insert, update, delete on public.perfil_visual from authenticated;
grant insert (user_id, aparencia) on public.perfil_visual to authenticated;
grant update (aparencia, skin_equipada) on public.perfil_visual to authenticated;

create policy "le o proprio inventario" on public.inventario for select to authenticated using (user_id = auth.uid());
create policy "le o proprio perfil visual" on public.perfil_visual for select to authenticated using (user_id = auth.uid());
create policy "cria o proprio perfil visual" on public.perfil_visual for insert to authenticated
  with check (user_id = auth.uid() and skin_equipada is null);
-- Equipar é validado no banco: só uma skin do próprio inventário. Trocar de tipo (m↔f) continua pendente (PROGRESSAO §1).
create policy "equipa o que possui" on public.perfil_visual for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (skin_equipada is null or exists (
      select 1 from public.inventario i where i.user_id = auth.uid() and i.tipo = 'skin' and i.item_id = skin_equipada))
  );

-- Trocar de tipo (m↔f) depois do cadastro ainda não foi decidido: o gatilho mantém a letra da aparência.
create function public.perfil_visual_mesmo_tipo() returns trigger language plpgsql set search_path = '' as $$
begin
  if left(new.aparencia, 1) <> left(old.aparencia, 1) then
    raise exception 'troca de tipo de personagem não permitida';
  end if;
  new.atualizado_em := now();
  return new;
end $$;
create trigger perfil_visual_mesmo_tipo before update on public.perfil_visual
  for each row execute function public.perfil_visual_mesmo_tipo();
