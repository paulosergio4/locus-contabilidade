-- =============================================================================
-- Lócus Ponto · assinatura do espelho do mês
-- O funcionário confere o espelho no app e assina. Fica guardado o resumo do mês
-- (horas previstas, trabalhadas, extras, faltas) e um código de segurança.
-- Assinatura não muda nem é apagada; se houver ajuste depois, o gestor vê a diferença.
-- =============================================================================

create table ecossistema.ponto_espelhos (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete restrict,
  funcionario_id uuid not null references ecossistema.ponto_funcionarios (id) on delete restrict,
  -- Primeiro dia do mês assinado.
  competencia date not null check (extract(day from competencia) = 1),
  totais jsonb not null,
  hash text not null,
  assinado_em timestamptz not null default now(),
  assinado_por uuid references ecossistema.perfis (id) on delete set null,
  unique (funcionario_id, competencia)
);
comment on table ecossistema.ponto_espelhos is 'Espelhos de ponto assinados pelo funcionário (Portaria 671, art. 84). Nunca alterados.';

create trigger ponto_espelhos_imutavel
before update or delete on ecossistema.ponto_espelhos
for each row execute function ecossistema_privado.marcacao_imutavel();

-- O funcionário assina o próprio espelho de um mês que já começou.
create or replace function ecossistema.assinar_espelho(p_conta uuid, p_competencia date, p_totais jsonb)
returns ecossistema.ponto_espelhos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_func ecossistema.ponto_funcionarios%rowtype;
  v_espelho ecossistema.ponto_espelhos%rowtype;
begin
  select * into v_func from ecossistema.ponto_funcionarios
  where conta_id = p_conta and usuario_id = (select auth.uid()) and ativo;
  if not found then
    raise exception 'Você não está cadastrado como funcionário desta empresa.' using errcode = '42501';
  end if;
  if p_competencia > current_date then
    raise exception 'Esse mês ainda não começou.' using errcode = '22023';
  end if;

  insert into ecossistema.ponto_espelhos (conta_id, funcionario_id, competencia, totais, hash, assinado_por)
  values (
    p_conta, v_func.id, date_trunc('month', p_competencia)::date, p_totais,
    encode(sha256(convert_to(concat_ws('|', v_func.id, v_func.cpf, date_trunc('month', p_competencia)::date, p_totais::text), 'UTF8')), 'hex'),
    (select auth.uid())
  )
  returning * into v_espelho;
  return v_espelho;
end;
$$;

alter table ecossistema.ponto_espelhos enable row level security;
grant select on ecossistema.ponto_espelhos to authenticated;
grant all on ecossistema.ponto_espelhos to service_role;

create policy "espelhos: gestor vê todos, funcionário vê os seus"
on ecossistema.ponto_espelhos for select to authenticated
using (
  ecossistema_privado.eh_gestor(conta_id)
  or exists (
    select 1 from ecossistema.ponto_funcionarios f
    where f.id = ponto_espelhos.funcionario_id and f.usuario_id = (select auth.uid())
  )
);

revoke execute on function ecossistema.assinar_espelho(uuid, date, jsonb) from public, anon;
grant execute on function ecossistema.assinar_espelho(uuid, date, jsonb) to authenticated, service_role;
