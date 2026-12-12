-- =============================================================================
-- Ecossistema · Lócus Nota: plano MEI com 5 notas e teste de 1 nota grátis
-- Decisão do Paulo (12/12/2026): Lócus Nota MEI = R$ 29,90 com até 5 notas por mês
-- (antes 15). O teste deixa de ser 30 dias e passa a ser uma nota grátis.
-- O plano Empresa continua com 50 notas.
-- =============================================================================

create or replace function ecossistema_privado.nota_limite(p_plano text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when p_plano = 'empresa' then 50 else 5 end;
$$;

-- Mesmo gatilho, trocando a regra do teste (prazo → uma nota).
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
  v_no_mes int;
  v_doc text := regexp_replace(coalesce(new.tomador ->> 'documento', ''), '[^0-9]', '', 'g');
begin
  -- Quem não é da empresa para aqui, sem saber nada da assinatura dela (o servidor não tem auth.uid()).
  if (select auth.uid()) is not null and not ecossistema_privado.eh_membro(new.conta_id) then
    raise exception 'Você não tem permissão para isso.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_assinatura from ecossistema.assinaturas
  where conta_id = new.conta_id and produto = 'nota';
  if v_assinatura.id is null or v_assinatura.situacao not in ('teste', 'ativa') then
    raise exception 'Sua assinatura do Lócus Nota não está ativa. Fale com a Lócus pelo WhatsApp.'
      using errcode = 'check_violation';
  end if;
  if new.tipo = 'produto' and v_assinatura.plano <> 'empresa' then
    raise exception 'A nota de produto faz parte do plano Empresa.' using errcode = 'check_violation';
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

  -- Teste grátis = uma nota (recusada não conta, para a pessoa poder corrigir e tentar de novo).
  -- Fica por último para os erros de preenchimento aparecerem antes.
  if v_assinatura.situacao = 'teste' and exists (
    select 1 from ecossistema.nota_emitidas where conta_id = new.conta_id and situacao <> 'recusada'
  ) then
    raise exception 'Sua nota grátis de teste já foi usada. Para continuar emitindo, assine o Lócus Nota.'
      using errcode = 'check_violation';
  end if;

  -- Notas do mês que contam no plano (recusadas não contam).
  select count(*) into v_no_mes from ecossistema.nota_emitidas
  where conta_id = new.conta_id
    and situacao <> 'recusada'
    and pedida_em >= date_trunc('month', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';

  new.valor_centavos := v_total;
  new.situacao := 'na_fila';
  new.extra := v_no_mes >= ecossistema_privado.nota_limite(v_assinatura.plano);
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


-- Começar a usar o Nota: o teste não tem mais data de fim (teste_ate fica vazio).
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
    raise exception 'Só o dono ou o gerente pode ligar o Lócus Nota.' using errcode = 'insufficient_privilege';
  end if;
  insert into ecossistema.assinaturas (conta_id, produto, plano, situacao, teste_ate)
  values (p_conta, 'nota', v_plano, 'teste', null)
  on conflict (conta_id, produto) do update
    set plano = excluded.plano, teste_ate = null
    where ecossistema.assinaturas.situacao = 'teste';
end;
$$;
