-- =============================================================================
-- Testes da compra de pacote pelo Asaas (20261229180000_ecossistema_nota_compra_asaas.sql).
-- Roda depois dos outros testes do Nota, no mesmo banco, com uma empresa nova só dele.
-- Pessoas: C = dono que compra · F = funcionário dele · Z = alguém de fora.
-- =============================================================================
\set C '00000000-0000-0000-0000-00000000cc01'
\set F '00000000-0000-0000-0000-00000000cc02'
\set Z '00000000-0000-0000-0000-00000000aa04'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'C', 'caio@pintura.test', '{"nome": "Caio"}'),
  (:'F', 'fabio@pintura.test', '{"nome": "Fábio"}');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'C', true);
select ecossistema.criar_conta('Caio Pinturas', '44.555.666/0001-77', array['nota']::ecossistema.produto[]) as conta \gset
select ecossistema.nota_comecar(:'conta', 'mei');
insert into ecossistema.conta_membros (conta_id, usuario_id, papel) values (:'conta', :'F', 'funcionario');

-- Pedido de 10 notas: preço vem do banco; dois toques devolvem o mesmo pedido.
select id as pedido from ecossistema.nota_pedir_pacote(:'conta', 10) \gset
select id as pedido2 from ecossistema.nota_pedir_pacote(:'conta', 10) \gset
select :'pedido' = :'pedido2' as mesmo \gset
\if :mesmo
\else
  select 1 / 0 as "FALHOU: segundo toque criou outro pedido";
\endif
select set_config('teste.conta', :'conta', true);
do $$
declare v ecossistema.nota_pacote_pedidos;
begin
  select * into v from ecossistema.nota_pacote_pedidos where id = (
    select id from ecossistema.nota_pacote_pedidos where notas = 10 limit 1);
  if v.valor_centavos <> 2990 or v.situacao <> 'aguardando' then
    raise exception 'FALHOU: pedido de 10 notas não é R$ 29,90 esperando pagamento';
  end if;
  if (ecossistema.nota_pedir_pacote(current_setting('teste.conta')::uuid, 50)).valor_centavos <> 7990 then
    raise exception 'FALHOU: pacote de 50 não custa R$ 79,90';
  end if;
  begin
    perform ecossistema.nota_pedir_pacote(current_setting('teste.conta')::uuid, 7);
    raise exception 'FALHOU: aceitou pacote que não existe';
  exception when check_violation then null;
  end;
  -- Pedido esperando pagamento não entra no saldo (só a nota grátis).
  if ecossistema.nota_saldo(current_setting('teste.conta')::uuid) <> 1 then
    raise exception 'FALHOU: pedido sem pagar entrou no saldo';
  end if;
  -- O app não muda pedido nem marca pago.
  begin
    update ecossistema.nota_pacote_pedidos set situacao = 'pago';
    raise exception 'FALHOU: app mudou o pedido';
  exception when insufficient_privilege then null;
  end;
  begin
    perform ecossistema.nota_pacote_pago('qualquer', 2990);
    raise exception 'FALHOU: app marcou pedido como pago';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- Funcionário vê, mas não compra; alguém de fora não vê nem compra.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'F', true);
select set_config('teste.conta', :'conta', true);
do $$ begin
  if (select count(*) from ecossistema.nota_pacote_pedidos) <> 2 then
    raise exception 'FALHOU: funcionário não vê os pedidos da empresa';
  end if;
  begin
    perform ecossistema.nota_pedir_pacote(current_setting('teste.conta')::uuid, 10);
    raise exception 'FALHOU: funcionário comprou';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Z', true);
select set_config('teste.conta', :'conta', true);
do $$ begin
  if exists (select 1 from ecossistema.nota_pacote_pedidos where conta_id = current_setting('teste.conta')::uuid) then
    raise exception 'FALHOU: estranho vê os pedidos';
  end if;
  begin
    perform ecossistema.nota_pedir_pacote(current_setting('teste.conta')::uuid, 10);
    raise exception 'FALHOU: estranho comprou';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- O Asaas avisa: pago a menos é recusado; pago certo vira pacote uma vez só.
begin;
set local role service_role;
update ecossistema.nota_pacote_pedidos set asaas_cobranca_id = 'pay_caio_1', link_pagamento = 'https://sandbox.asaas.com/i/x'
where id = :'pedido';
select set_config('teste.conta', :'conta', true);
do $$ begin
  begin
    perform ecossistema.nota_pacote_pago('pay_caio_1', 1000);
    raise exception 'FALHOU: aceitou pagamento menor';
  exception when check_violation then null;
  end;
  perform ecossistema.nota_pacote_pago('pay_caio_1', 2990);
  perform ecossistema.nota_pacote_pago('pay_caio_1', 2990); -- aviso repetido
  if ecossistema.nota_saldo(current_setting('teste.conta')::uuid) <> 11 then
    raise exception 'FALHOU: saldo depois da compra não é 11 (1 grátis + 10)';
  end if;
  if (select count(*) from ecossistema.nota_pacotes where conta_id = current_setting('teste.conta')::uuid) <> 1 then
    raise exception 'FALHOU: aviso repetido creditou duas vezes';
  end if;
  if (select situacao from ecossistema.assinaturas where conta_id = current_setting('teste.conta')::uuid and produto = 'nota') <> 'ativa' then
    raise exception 'FALHOU: compra não ativou o Nota';
  end if;
  if ecossistema.nota_pacote_pago('pay_que_nao_existe', 2990) is not null then
    raise exception 'FALHOU: cobrança desconhecida achou pacote';
  end if;
  -- Devolução: o pacote sai do saldo.
  perform ecossistema.nota_pacote_cancelado('pay_caio_1');
  if ecossistema.nota_saldo(current_setting('teste.conta')::uuid) <> 1 then
    raise exception 'FALHOU: pacote devolvido continuou no saldo';
  end if;
  if (select situacao from ecossistema.nota_pacote_pedidos where asaas_cobranca_id = 'pay_caio_1') <> 'cancelado' then
    raise exception 'FALHOU: pedido devolvido não ficou cancelado';
  end if;
end $$;
commit;

-- Depois de cancelado, o próximo pedido de 10 é novo.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'C', true);
select id as pedido3 from ecossistema.nota_pedir_pacote(:'conta', 10) \gset
select :'pedido' <> :'pedido3' as novo \gset
\if :novo
\else
  select 1 / 0 as "FALHOU: pedido novo reaproveitou o cancelado";
\endif
commit;
