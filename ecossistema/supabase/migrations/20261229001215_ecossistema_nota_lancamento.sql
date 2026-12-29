-- =============================================================================
-- Ecossistema · Lócus Nota: chave de lançamento da emissão
-- O app vai ao ar antes de a emissão de verdade estar comprovada (falta o teste na
-- produção restrita do governo com um certificado A1). Até lá:
--   * ninguém pede nota de verdade: o banco recusa o pedido, mesmo vindo de fora do app;
--   * só as empresas da lista de teste (a da Lócus, para o piloto) conseguem pedir;
--   * o app lê a chave e mostra "a emissão abre no lançamento" no lugar do botão.
-- Para abrir para todo mundo, basta um comando no SQL Editor (ver ecossistema/supabase/README.md):
--   update ecossistema.nota_lancamento set emissao_aberta = true;
-- =============================================================================

create table ecossistema.nota_lancamento (
  id boolean primary key default true check (id),
  emissao_aberta boolean not null default false,
  atualizado_em timestamptz not null default now()
);
insert into ecossistema.nota_lancamento (id, emissao_aberta) values (true, false)
on conflict (id) do nothing;
comment on table ecossistema.nota_lancamento is
  'Linha única: a emissão do Lócus Nota está aberta para todos? Só o painel do Supabase muda.';

-- Empresas que podem emitir antes do lançamento (piloto). Só o painel do Supabase mexe.
create table ecossistema_privado.nota_testadores (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  incluida_em timestamptz not null default now()
);

alter table ecossistema.nota_lancamento enable row level security;
alter table ecossistema_privado.nota_testadores enable row level security;
revoke all on ecossistema.nota_lancamento from public, anon, authenticated;
revoke all on ecossistema_privado.nota_testadores from public, anon, authenticated;
grant select on ecossistema.nota_lancamento to anon, authenticated;
create policy "lançamento: todos leem" on ecossistema.nota_lancamento
  for select to anon, authenticated using (true);
grant select on ecossistema.nota_lancamento to service_role;
grant usage on schema ecossistema_privado to service_role;
grant select, insert, delete on ecossistema_privado.nota_testadores to service_role;

-- A empresa pode pedir nota agora? (aberta para todos, ou empresa do piloto)
-- Quem não é da empresa recebe sempre "não", sem saber se ela está no piloto.
create or replace function ecossistema.nota_pode_emitir(p_conta uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select ((select auth.uid()) is null or ecossistema_privado.eh_membro(p_conta))
     and (coalesce((select emissao_aberta from ecossistema.nota_lancamento where id), false)
          or exists (select 1 from ecossistema_privado.nota_testadores where conta_id = p_conta));
$$;
revoke all on function ecossistema.nota_pode_emitir(uuid) from public;
grant execute on function ecossistema.nota_pode_emitir(uuid) to authenticated, service_role;

-- Gatilho antes do nota_preparar (os gatilhos rodam em ordem alfabética do nome).
create or replace function ecossistema_privado.nota_conferir_lancamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Quem não é da empresa para aqui, como no nota_preparar.
  if (select auth.uid()) is not null and not ecossistema_privado.eh_membro(new.conta_id) then
    raise exception 'Você não tem permissão para isso.' using errcode = 'insufficient_privilege';
  end if;
  if not ecossistema.nota_pode_emitir(new.conta_id) then
    raise exception 'A emissão do Lócus Nota abre no lançamento. Avisamos você pelo WhatsApp.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger nota_a_conferir_lancamento
before insert on ecossistema.nota_emitidas
for each row execute function ecossistema_privado.nota_conferir_lancamento();
