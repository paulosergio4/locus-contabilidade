-- =============================================================================
-- Ecossistema · Lócus Nota: compra de pacote pelo Asaas
--
-- Até aqui o pacote era pedido pelo WhatsApp e a Lócus registrava o pago à mão
-- (ecossistema_privado.nota_creditar_pacote). Agora (decisão do Paulo, 29/12/2026) o dono ou o
-- gerente compra pelo app: a função nota-pacote-comprar cria a cobrança no Asaas e o cliente
-- paga por Pix, boleto ou cartão na página do Asaas. Quando o Asaas avisa (função asaas-aviso),
-- o banco registra o pacote pago pelo mesmo nota_creditar_pacote. O registro à mão continua
-- valendo para quem pagar por fora.
--
-- Nada muda no saldo nem em nota_pacotes: o pedido de compra fica numa tabela à parte e só
-- vira pacote quando é pago.
-- =============================================================================

-- Cliente da empresa no Asaas (um por conta, criado na primeira compra).
alter table ecossistema.contas add column asaas_cliente_id text unique;

create type ecossistema.nota_pedido_situacao as enum ('aguardando', 'pago', 'cancelado');

create table ecossistema.nota_pacote_pedidos (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  notas int not null check (notas between 1 and 10000),
  valor_centavos bigint not null check (valor_centavos >= 0),
  situacao ecossistema.nota_pedido_situacao not null default 'aguardando',
  -- Preenchidos só pelo servidor, com a resposta do Asaas.
  asaas_cobranca_id text unique,
  link_pagamento text,
  -- O pacote registrado quando o pagamento cai.
  pacote_id uuid references ecossistema.nota_pacotes (id) on delete set null,
  pedido_por uuid references ecossistema.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  pago_em timestamptz
);
create index nota_pacote_pedidos_conta_idx on ecossistema.nota_pacote_pedidos (conta_id, criado_em desc);
comment on table ecossistema.nota_pacote_pedidos is
  'Pedidos de compra de pacote pelo Asaas. Viram pacote (nota_pacotes) quando o pagamento cai.';

alter table ecossistema.nota_pacote_pedidos enable row level security;
revoke all on ecossistema.nota_pacote_pedidos from public, anon, authenticated;
grant select on ecossistema.nota_pacote_pedidos to authenticated;
grant select, insert, update, delete on ecossistema.nota_pacote_pedidos to service_role;
create policy "pedidos de pacote: ver os da própria empresa" on ecossistema.nota_pacote_pedidos
  for select to authenticated using (ecossistema_privado.eh_membro(conta_id));

-- Pacotes à venda (iguais a PACOTES em web/nota/js/calculo.js). Tamanho desconhecido = nulo.
create or replace function ecossistema_privado.nota_pacote_preco(p_notas int)
returns bigint
language sql
immutable
set search_path = ''
as $$
  select case p_notas when 10 then 2990::bigint when 50 then 7990::bigint end;
$$;
revoke all on function ecossistema_privado.nota_pacote_preco(int) from public, anon, authenticated;

-- O dono ou o gerente pede um pacote (10 ou 50 notas). Se já existe um pedido do mesmo tamanho
-- esperando pagamento, devolve o mesmo (dois toques no botão não geram duas cobranças).
create or replace function ecossistema.nota_pedir_pacote(p_conta uuid, p_notas int)
returns ecossistema.nota_pacote_pedidos
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido ecossistema.nota_pacote_pedidos;
  v_valor bigint := ecossistema_privado.nota_pacote_preco(p_notas);
begin
  if not ecossistema_privado.eh_gestor(p_conta) then
    raise exception 'Só o dono ou o gerente compra notas.' using errcode = 'insufficient_privilege';
  end if;
  if v_valor is null then
    raise exception 'Esse pacote não existe.' using errcode = 'check_violation';
  end if;
  if not exists (
    select 1 from ecossistema.assinaturas
    where conta_id = p_conta and produto = 'nota' and situacao <> 'cancelada'
  ) then
    raise exception 'O Lócus Nota desta empresa está parado. Fale com a Lócus pelo WhatsApp.'
      using errcode = 'check_violation';
  end if;

  select * into v_pedido from ecossistema.nota_pacote_pedidos
  where conta_id = p_conta and situacao = 'aguardando' and notas = p_notas and valor_centavos = v_valor
  order by criado_em desc
  limit 1
  for update;
  if v_pedido.id is not null then
    return v_pedido;
  end if;

  insert into ecossistema.nota_pacote_pedidos (conta_id, notas, valor_centavos, pedido_por)
  values (p_conta, p_notas, v_valor, (select auth.uid()))
  returning * into v_pedido;
  return v_pedido;
end;
$$;
revoke all on function ecossistema.nota_pedir_pacote(uuid, int) from public, anon;
grant execute on function ecossistema.nota_pedir_pacote(uuid, int) to authenticated, service_role;

-- Pagamento confirmado pelo Asaas. Só a chave de serviço chama (função asaas-aviso).
-- Aviso repetido não credita duas vezes. Devolve o pacote criado, ou nulo.
create or replace function ecossistema.nota_pacote_pago(p_cobranca text, p_valor_centavos bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido ecossistema.nota_pacote_pedidos;
  v_pacote uuid;
begin
  select * into v_pedido from ecossistema.nota_pacote_pedidos where asaas_cobranca_id = p_cobranca for update;
  if v_pedido.id is null or v_pedido.situacao <> 'aguardando' then
    return v_pedido.pacote_id;
  end if;
  if p_valor_centavos < v_pedido.valor_centavos then
    raise exception 'Valor pago (%) menor que o do pacote (%).', p_valor_centavos, v_pedido.valor_centavos
      using errcode = 'check_violation';
  end if;
  v_pacote := ecossistema_privado.nota_creditar_pacote(
    v_pedido.conta_id, v_pedido.notas, v_pedido.valor_centavos, 'asaas ' || p_cobranca
  );
  update ecossistema.nota_pacote_pedidos
  set situacao = 'pago', pago_em = now(), pacote_id = v_pacote
  where id = v_pedido.id;
  return v_pacote;
end;
$$;

-- Cobrança vencida, apagada ou devolvida. Se já tinha sido paga (devolução ou chargeback),
-- o pacote sai do saldo (o saldo pode ficar negativo: aí só emite depois de comprar outro).
create or replace function ecossistema.nota_pacote_cancelado(p_cobranca text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido ecossistema.nota_pacote_pedidos;
begin
  select * into v_pedido from ecossistema.nota_pacote_pedidos where asaas_cobranca_id = p_cobranca for update;
  if v_pedido.id is null or v_pedido.situacao = 'cancelado' then
    return v_pedido.conta_id;
  end if;
  if v_pedido.pacote_id is not null then
    delete from ecossistema.nota_pacotes where id = v_pedido.pacote_id;
  end if;
  update ecossistema.nota_pacote_pedidos set situacao = 'cancelado', pacote_id = null where id = v_pedido.id;
  return v_pedido.conta_id;
end;
$$;

revoke all on function ecossistema.nota_pacote_pago(text, bigint) from public, anon, authenticated;
revoke all on function ecossistema.nota_pacote_cancelado(text) from public, anon, authenticated;
grant execute on function ecossistema.nota_pacote_pago(text, bigint) to service_role;
grant execute on function ecossistema.nota_pacote_cancelado(text) to service_role;
-- nota_pacote_pago chama o registro do pacote, que é do esquema privado.
grant usage on schema ecossistema_privado to service_role;
grant execute on function ecossistema_privado.nota_creditar_pacote(uuid, int, bigint, text) to service_role;
