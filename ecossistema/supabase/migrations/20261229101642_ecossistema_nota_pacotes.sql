-- =============================================================================
-- Ecossistema · Lócus Nota: pacotes de notas no lugar do plano mensal
-- Como está no site desde 24/12/2026: sem mensalidade. A empresa compra um pacote
-- (10 notas por R$ 29,90 ou 50 notas por R$ 79,90), as notas não vencem e cada nota
-- pedida usa uma do saldo. A primeira nota é grátis.
--
-- Saldo = 1 (nota grátis) + notas dos pacotes pagos − notas pedidas que não foram recusadas.
-- Nota recusada não gasta saldo (a pessoa corrige e tenta de novo). Nota cancelada gasta.
--
-- O plano ("mei" ou "empresa") continua dizendo só o tipo de empresa: o "empresa" emite
-- também nota de produto. A coluna "extra" das notas deixa de ser usada (fica sempre falsa).
-- Quem registra o pacote pago é a Lócus, pelo painel do Supabase (ver ecossistema/supabase/README.md),
-- até a cobrança automática (Lócus Honorários / Asaas) ficar pronta.
-- =============================================================================

create table ecossistema.nota_pacotes (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  notas int not null check (notas between 1 and 10000),
  valor_centavos bigint not null check (valor_centavos >= 0),
  -- Como foi pago e o comprovante (ex.: "pix 28/12", id da cobrança no Asaas).
  pagamento text check (length(pagamento) <= 200),
  comprado_em timestamptz not null default now()
);
create index nota_pacotes_conta_idx on ecossistema.nota_pacotes (conta_id, comprado_em desc);
comment on table ecossistema.nota_pacotes is
  'Pacotes de notas pagos. Só a Lócus registra; quem é da empresa vê os da própria empresa.';

alter table ecossistema.nota_pacotes enable row level security;
revoke all on ecossistema.nota_pacotes from public, anon, authenticated;
grant select on ecossistema.nota_pacotes to authenticated;
grant select, insert, update, delete on ecossistema.nota_pacotes to service_role;
create policy "pacotes: ver os da própria empresa" on ecossistema.nota_pacotes
  for select to authenticated using (ecossistema_privado.eh_membro(conta_id));

-- Notas que ainda dá para pedir. Quem é da empresa (ou o servidor) pode perguntar.
create or replace function ecossistema.nota_saldo(p_conta uuid)
returns int
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not ecossistema_privado.eh_membro(p_conta) then
    raise exception 'Você não tem permissão para isso.' using errcode = 'insufficient_privilege';
  end if;
  return 1
    + coalesce((select sum(notas) from ecossistema.nota_pacotes where conta_id = p_conta), 0)::int
    - (select count(*) from ecossistema.nota_emitidas where conta_id = p_conta and situacao <> 'recusada')::int;
end;
$$;
revoke all on function ecossistema.nota_saldo(uuid) from public;
grant execute on function ecossistema.nota_saldo(uuid) to authenticated, service_role;

-- Mesmo gatilho de antes, trocando o plano mensal (limite e nota extra) pelo saldo.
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
  select * into v_assinatura from ecossistema.assinaturas
  where conta_id = new.conta_id and produto = 'nota';
  if v_assinatura.id is null or v_assinatura.situacao not in ('teste', 'ativa') then
    raise exception 'O Lócus Nota desta empresa está parado. Fale com a Lócus pelo WhatsApp.'
      using errcode = 'check_violation';
  end if;
  if new.tipo = 'produto' and v_assinatura.plano <> 'empresa' then
    raise exception 'A nota de produto é só para empresa do Simples. Fale com a Lócus.' using errcode = 'check_violation';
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

  -- Saldo por último, para os erros de preenchimento aparecerem antes. Trava a empresa
  -- enquanto confere, para dois pedidos ao mesmo tempo não gastarem a mesma nota.
  perform 1 from ecossistema.assinaturas where id = v_assinatura.id for update;
  if ecossistema.nota_saldo(new.conta_id) <= 0 then
    raise exception 'Suas notas acabaram. Compre um pacote para continuar: fale com a Lócus pelo WhatsApp.'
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

-- Registrar um pacote pago (a Lócus roda no SQL Editor; o app não chama).
create or replace function ecossistema_privado.nota_creditar_pacote(
  p_conta uuid, p_notas int, p_valor_centavos bigint, p_pagamento text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into ecossistema.nota_pacotes (conta_id, notas, valor_centavos, pagamento)
  values (p_conta, p_notas, p_valor_centavos, p_pagamento)
  returning id into v_id;
  -- Quem comprou volta a emitir (saindo do teste ou de um atraso). Empresa cancelada pela
  -- Lócus continua parada: reativar é decisão da Lócus, à mão.
  update ecossistema.assinaturas set situacao = 'ativa'
  where conta_id = p_conta and produto = 'nota' and situacao in ('teste', 'atrasada');
  return v_id;
end;
$$;
revoke all on function ecossistema_privado.nota_creditar_pacote(uuid, int, bigint, text)
  from public, anon, authenticated;
grant execute on function ecossistema_privado.nota_creditar_pacote(uuid, int, bigint, text) to service_role;
