-- =============================================================================
-- Ecossistema · Lócus Nota: pacotes de notas pré-pagos
--
-- Antes: planos mensais (MEI com 5 notas, Empresa com 50) e nota extra acima disso.
-- Agora (decisão do Paulo, 24/12/2026): a empresa compra um pacote, pago uma vez pelo
-- Asaas: 10 notas por R$ 29,90 ou, para quem emite mais, 50 notas por R$ 79,90.
-- Cada nota pedida usa uma nota do saldo. As notas
-- não vencem: ficam guardadas até serem usadas. A nota grátis de teste vira um pacote
-- de 1 nota.
--
--   saldo = notas dos pacotes pagos − notas pedidas que não foram recusadas
--
-- Nota recusada (pela prefeitura ou pela Sefaz) não gasta saldo, para a pessoa corrigir
-- e tentar de novo. Nota cancelada depois de emitida gasta, porque ela saiu.
-- O plano (mei ou empresa) continua só para liberar a nota de produto.
-- =============================================================================

-- ------------------------------------------------------------- pacotes -----
create type ecossistema.nota_pacote_origem as enum ('compra', 'teste', 'cortesia');
create type ecossistema.nota_pacote_situacao as enum ('aguardando', 'pago', 'cancelado');

create table ecossistema.nota_pacotes (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  origem ecossistema.nota_pacote_origem not null default 'compra',
  notas int not null check (notas between 1 and 1000),
  valor_centavos bigint not null default 0 check (valor_centavos >= 0),
  situacao ecossistema.nota_pacote_situacao not null default 'aguardando',
  -- Preenchidos só pelo servidor, com a resposta do Asaas.
  asaas_cobranca_id text unique,
  link_pagamento text,
  pedido_por uuid references ecossistema.perfis (id) on delete set null,
  criado_em timestamptz not null default now(),
  pago_em timestamptz
);
create index nota_pacotes_conta_idx on ecossistema.nota_pacotes (conta_id, criado_em desc);
comment on table ecossistema.nota_pacotes is
  'Pacotes de notas comprados (ou ganhos no teste). Só os pagos entram no saldo. Escrita só pelo servidor.';

-- Cliente da empresa no Asaas (um por conta, criado na primeira compra).
alter table ecossistema.contas add column asaas_cliente_id text unique;

-- Pacotes à venda: "10" (10 notas por R$ 29,90) e "50" (50 notas por R$ 79,90).
-- Mudar preço ou tamanho = nova migração com esta função. Tipo desconhecido = nada.
create or replace function ecossistema_privado.nota_pacote_oferta(p_tipo text, out notas int, out valor_centavos bigint)
language sql
immutable
set search_path = ''
as $$
  select o.notas, o.valor_centavos
  from (values ('10', 10, 2990::bigint), ('50', 50, 7990::bigint)) as o (tipo, notas, valor_centavos)
  where o.tipo = p_tipo;
$$;

-- Saldo de notas de uma conta (sem conferir quem pergunta: uso interno).
create or replace function ecossistema_privado.nota_saldo(p_conta uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select (
    coalesce((select sum(notas) from ecossistema.nota_pacotes
              where conta_id = p_conta and situacao = 'pago'), 0)
    - (select count(*) from ecossistema.nota_emitidas
       where conta_id = p_conta and situacao <> 'recusada')
  )::int;
$$;

-- Saldo para o app: só quem é da empresa vê.
create or replace function ecossistema.nota_saldo(p_conta uuid)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not ecossistema_privado.eh_membro(p_conta) then
    raise exception 'Você não tem permissão para isso.' using errcode = 'insufficient_privilege';
  end if;
  return ecossistema_privado.nota_saldo(p_conta);
end;
$$;

-- --------------------------------------------- pedido de nota usa o saldo -----
create or replace function ecossistema_privado.nota_preparar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_assinatura ecossistema.assinaturas;
  v_item jsonb;
  v_total bigint := 0;
  v_doc text := regexp_replace(coalesce(new.tomador ->> 'documento', ''), '[^0-9]', '', 'g');
begin
  -- Quem não é da empresa para aqui, sem saber nada da assinatura dela (o servidor não tem auth.uid()).
  if (select auth.uid()) is not null and not ecossistema_privado.eh_membro(new.conta_id) then
    raise exception 'Você não tem permissão para isso.' using errcode = 'insufficient_privilege';
  end if;
  -- "for update": dois pedidos ao mesmo tempo esperam um pelo outro e não gastam a mesma nota.
  select * into v_assinatura from ecossistema.assinaturas
  where conta_id = new.conta_id and produto = 'nota'
  for update;
  if v_assinatura.id is null or v_assinatura.situacao not in ('teste', 'ativa') then
    raise exception 'O Lócus Nota não está ligado nesta empresa. Fale com a Lócus pelo WhatsApp.'
      using errcode = 'check_violation';
  end if;
  if new.tipo = 'produto' and v_assinatura.plano <> 'empresa' then
    raise exception 'A nota de produto é só para empresas fora do MEI.' using errcode = 'check_violation';
  end if;

  -- Documento do cliente: vazio (serviço para quem não quis informar) ou CPF/CNPJ.
  if v_doc <> '' and v_doc !~ '^([0-9]{11}|[0-9]{14})$' then
    raise exception 'Confira o CPF ou CNPJ do cliente.' using errcode = 'check_violation';
  end if;
  if new.tipo = 'produto' and v_doc = '' then
    raise exception 'A nota de produto precisa do CPF ou CNPJ do cliente.' using errcode = 'check_violation';
  end if;
  new.tomador := jsonb_set(new.tomador, '{documento}', to_jsonb(v_doc));

  for v_item in select * from jsonb_array_elements(new.itens) loop
    if length(coalesce(v_item ->> 'descricao', '')) < 2 then
      raise exception 'Escreva o que foi feito ou vendido.' using errcode = 'check_violation';
    end if;
    if coalesce((v_item ->> 'valor_unitario_centavos')::bigint, 0) <= 0
       or coalesce((v_item ->> 'quantidade')::numeric, 0) <= 0 then
      raise exception 'Valor e quantidade precisam ser maiores que zero.' using errcode = 'check_violation';
    end if;
    if new.tipo = 'produto' and coalesce(v_item ->> 'ncm', '') !~ '^[0-9]{8}$' then
      raise exception 'Falta o código NCM do produto (8 números).' using errcode = 'check_violation';
    end if;
    v_total := v_total + round((v_item ->> 'quantidade')::numeric * (v_item ->> 'valor_unitario_centavos')::bigint);
  end loop;

  if new.cliente_id is not null and not exists (
    select 1 from ecossistema.nota_clientes where id = new.cliente_id and conta_id = new.conta_id
  ) then
    raise exception 'Cliente não encontrado.' using errcode = 'foreign_key_violation';
  end if;
  if new.refeita_de is not null and not exists (
    select 1 from ecossistema.nota_emitidas where id = new.refeita_de and conta_id = new.conta_id
  ) then
    raise exception 'Nota de origem não encontrada.' using errcode = 'foreign_key_violation';
  end if;

  -- Saldo por último, para os erros de preenchimento aparecerem antes.
  if ecossistema_privado.nota_saldo(new.conta_id) < 1 then
    raise exception 'Suas notas acabaram. Compre um pacote de 10 notas para continuar emitindo.'
      using errcode = 'check_violation';
  end if;

  new.valor_centavos := v_total;
  new.situacao := 'na_fila';
  new.extra := false;
  new.numero := null;
  new.chave := null;
  new.link_pdf := null;
  new.link_xml := null;
  new.motivo_recusa := null;
  new.motivo_cancelamento := null;
  new.provedor_ref := null;
  new.autorizada_em := null;
  new.pedida_em := now();
  new.criado_por := (select auth.uid());
  return new;
end;
$$;

-- Limite mensal deixa de existir (a coluna "extra" fica sempre falsa nas notas novas).
drop function if exists ecossistema_privado.nota_limite(text);

-- ------------------------------------------ começar ganha 1 nota de teste -----
create or replace function ecossistema.nota_comecar(p_conta uuid, p_regime ecossistema.nota_regime)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plano text := case when p_regime = 'mei' then 'mei' else 'empresa' end;
begin
  if not ecossistema_privado.eh_gestor(p_conta) then
    raise exception 'Só o dono ou o gerente liga o Lócus Nota.' using errcode = 'insufficient_privilege';
  end if;
  insert into ecossistema.assinaturas (conta_id, produto, plano, situacao, teste_ate)
  values (p_conta, 'nota', v_plano, 'teste', null)
  on conflict (conta_id, produto) do update
    set plano = excluded.plano, teste_ate = null
    where ecossistema.assinaturas.situacao = 'teste';
  -- A nota grátis, uma vez por empresa.
  if not exists (select 1 from ecossistema.nota_pacotes where conta_id = p_conta and origem = 'teste') then
    insert into ecossistema.nota_pacotes (conta_id, origem, notas, valor_centavos, situacao, pago_em, pedido_por)
    values (p_conta, 'teste', 1, 0, 'pago', now(), (select auth.uid()));
  end if;
end;
$$;

-- Empresas que já tinham ligado o Nota ganham a nota grátis como pacote de teste.
insert into ecossistema.nota_pacotes (conta_id, origem, notas, valor_centavos, situacao, pago_em)
select a.conta_id, 'teste', 1, 0, 'pago', a.criado_em
from ecossistema.assinaturas a
where a.produto = 'nota'
  and not exists (select 1 from ecossistema.nota_pacotes p where p.conta_id = a.conta_id and p.origem = 'teste');

-- ------------------------------------------------------ comprar um pacote -----
-- O dono ou o gerente pede um pacote ("10" ou "50"). Se já existe um do mesmo tamanho
-- esperando pagamento, devolve o mesmo (assim dois toques no botão não geram duas cobranças).
-- Quem cria a cobrança no Asaas é a função nota-pacote-comprar, no servidor, que depois grava
-- o id e o link aqui.
create or replace function ecossistema.nota_pedir_pacote(p_conta uuid, p_tipo text default '10')
returns ecossistema.nota_pacotes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pacote ecossistema.nota_pacotes;
  v_oferta record;
begin
  if not ecossistema_privado.eh_gestor(p_conta) then
    raise exception 'Só o dono ou o gerente compra notas.' using errcode = 'insufficient_privilege';
  end if;
  if not exists (
    select 1 from ecossistema.assinaturas
    where conta_id = p_conta and produto = 'nota' and situacao in ('teste', 'ativa')
  ) then
    raise exception 'O Lócus Nota não está ligado nesta empresa.' using errcode = 'check_violation';
  end if;
  select * into v_oferta from ecossistema_privado.nota_pacote_oferta(p_tipo);
  if v_oferta.notas is null then
    raise exception 'Esse pacote não existe.' using errcode = 'check_violation';
  end if;

  select * into v_pacote from ecossistema.nota_pacotes
  where conta_id = p_conta and origem = 'compra' and situacao = 'aguardando'
    and notas = v_oferta.notas and valor_centavos = v_oferta.valor_centavos
  order by criado_em desc
  limit 1
  for update;
  if v_pacote.id is not null then
    return v_pacote;
  end if;

  insert into ecossistema.nota_pacotes (conta_id, origem, notas, valor_centavos, situacao, pedido_por)
  values (p_conta, 'compra', v_oferta.notas, v_oferta.valor_centavos, 'aguardando', (select auth.uid()))
  returning * into v_pacote;
  return v_pacote;
end;
$$;

-- Pagamento confirmado pelo Asaas. Só a chave de serviço chama (função asaas-aviso, no servidor).
-- Pode ser chamada mais de uma vez para a mesma cobrança: só a primeira muda algo.
-- Devolve a conta do pacote, ou nada se a cobrança não é de nenhum pacote.
create or replace function ecossistema.nota_pacote_pago(p_cobranca text, p_valor_centavos bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pacote ecossistema.nota_pacotes;
begin
  select * into v_pacote from ecossistema.nota_pacotes where asaas_cobranca_id = p_cobranca for update;
  if v_pacote.id is null then
    return null;
  end if;
  if v_pacote.situacao = 'aguardando' then
    if p_valor_centavos < v_pacote.valor_centavos then
      raise exception 'Valor pago (%) menor que o do pacote (%).', p_valor_centavos, v_pacote.valor_centavos
        using errcode = 'check_violation';
    end if;
    update ecossistema.nota_pacotes set situacao = 'pago', pago_em = now() where id = v_pacote.id;
    -- Comprou: deixa de ser teste.
    update ecossistema.assinaturas set situacao = 'ativa'
    where conta_id = v_pacote.conta_id and produto = 'nota' and situacao = 'teste';
  end if;
  return v_pacote.conta_id;
end;
$$;

-- Cobrança apagada, vencida sem pagar ou devolvida. Um pacote devolvido sai do saldo
-- (o saldo pode ficar negativo: aí a empresa só emite depois de comprar outro).
create or replace function ecossistema.nota_pacote_cancelado(p_cobranca text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pacote ecossistema.nota_pacotes;
begin
  update ecossistema.nota_pacotes set situacao = 'cancelado'
  where asaas_cobranca_id = p_cobranca and situacao <> 'cancelado'
  returning * into v_pacote;
  return v_pacote.conta_id;
end;
$$;

-- ---------------------------------------------------------- permissões -----
alter table ecossistema.nota_pacotes enable row level security;
revoke all on ecossistema.nota_pacotes from anon, authenticated;
grant select on ecossistema.nota_pacotes to authenticated;
create policy "nota pacotes: membros veem"
on ecossistema.nota_pacotes for select to authenticated
using ((select ecossistema_privado.eh_membro(conta_id)));

grant all on ecossistema.nota_pacotes to service_role;

revoke execute on function ecossistema.nota_saldo(uuid) from public, anon;
grant execute on function ecossistema.nota_saldo(uuid) to authenticated, service_role;
revoke execute on function ecossistema.nota_pedir_pacote(uuid, text) from public, anon;
grant execute on function ecossistema.nota_pedir_pacote(uuid, text) to authenticated, service_role;

revoke execute on function ecossistema_privado.nota_saldo(uuid) from public, anon, authenticated;
revoke execute on function ecossistema_privado.nota_pacote_oferta(text) from public, anon, authenticated;
revoke execute on function ecossistema.nota_pacote_pago(text, bigint) from public, anon, authenticated;
revoke execute on function ecossistema.nota_pacote_cancelado(text) from public, anon, authenticated;
grant usage on schema ecossistema_privado to service_role;
grant execute on function ecossistema.nota_pacote_pago(text, bigint) to service_role;
grant execute on function ecossistema.nota_pacote_cancelado(text) to service_role;
grant execute on function ecossistema_privado.nota_saldo(uuid) to service_role;
