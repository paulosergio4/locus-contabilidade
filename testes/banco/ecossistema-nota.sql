-- =============================================================================
-- Testes do banco do Lócus Nota (Ecossistema Lócus).
-- Roda depois de ecossistema.sql, no mesmo banco. Um teste que falha interrompe
-- tudo com a mensagem "FALHOU: ...".
-- Pessoas: M = MEI (cabeleireira) · E = dona de uma empresa do Simples ·
--          A = ajudante da M (funcionária na conta) · Z = alguém de fora.
-- =============================================================================
\set M '00000000-0000-0000-0000-00000000aa01'
\set E '00000000-0000-0000-0000-00000000aa02'
\set A '00000000-0000-0000-0000-00000000aa03'
\set Z '00000000-0000-0000-0000-00000000aa04'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'M', 'mari@salao.test', '{"nome": "Mari"}'),
  (:'E', 'elisa@loja.test', '{"nome": "Elisa"}'),
  (:'A', 'ana@salao.test', '{"nome": "Ana"}'),
  (:'Z', 'ze@fora.test', '{"nome": "Zé"}');

-- ------------------------------------------------- MEI liga o Lócus Nota -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);

select ecossistema.criar_conta('Mari Salão', '22.333.444/0001-55', array['nota']::ecossistema.produto[]) as salao \gset
select ecossistema.nota_comecar(:'salao', 'mei');

do $$ begin
  if (select plano from ecossistema.assinaturas where produto = 'nota') <> 'mei' then
    raise exception 'FALHOU: MEI não ficou no plano mei';
  end if;
  if (select teste_ate from ecossistema.assinaturas where produto = 'nota') is not null then
    raise exception 'FALHOU: teste do Nota ainda tem data de fim';
  end if;
  if ecossistema.nota_saldo((select id from ecossistema.contas limit 1)) <> 1 then
    raise exception 'FALHOU: começar não deu a nota grátis';
  end if;
end $$;
-- Ligar de novo não dá outra nota grátis.
select ecossistema.nota_comecar(:'salao', 'mei');
do $$ begin
  if ecossistema.nota_saldo((select id from ecossistema.contas limit 1)) <> 1 then
    raise exception 'FALHOU: ligar de novo deu mais uma nota grátis';
  end if;
end $$;

insert into ecossistema.nota_empresas (conta_id, regime, cnae, municipio, municipio_ibge, uf, servico_codigo)
values (:'salao', 'mei', '9602501', 'Pompéu', '3152006', 'MG', '06.01');
insert into ecossistema.nota_clientes (conta_id, documento, nome) values (:'salao', '52998224725', 'Joana Cliente')
returning id as joana \gset
insert into ecossistema.nota_itens (conta_id, descricao, valor_centavos, servico_codigo)
values (:'salao', 'Corte de cabelo', 5000, '06.01');
insert into ecossistema.conta_membros (conta_id, usuario_id, papel) values (:'salao', :'A', 'funcionario');

-- Pedido de nota: o banco soma o valor e coloca na fila, mesmo que o app mande outro valor.
insert into ecossistema.nota_emitidas (conta_id, cliente_id, tomador, itens)
values (
  :'salao', :'joana', '{"nome": "Joana Cliente", "documento": "529.982.247-25"}',
  '[{"descricao": "Corte e escova", "quantidade": 2, "valor_unitario_centavos": 5000}]'
)
returning id as nota1 \gset

do $$ begin
  if (select valor_centavos from ecossistema.nota_emitidas) <> 10000 then raise exception 'FALHOU: valor da nota não foi somado'; end if;
  if (select situacao from ecossistema.nota_emitidas) <> 'na_fila' then raise exception 'FALHOU: nota não entrou na fila'; end if;
  if (select tomador ->> 'documento' from ecossistema.nota_emitidas) <> '52998224725' then
    raise exception 'FALHOU: CPF do cliente não foi limpo';
  end if;
  if (select criado_por from ecossistema.nota_emitidas) <> auth.uid() then raise exception 'FALHOU: criado_por errado'; end if;
end $$;

-- O app não escolhe a situação nem o número da nota.
do $$ begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens, situacao)
    values ((select id from ecossistema.contas limit 1), '[{"descricao": "x x", "quantidade": 1, "valor_unitario_centavos": 1}]', 'autorizada');
    raise exception 'FALHOU: app gravou a situação da nota';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Nota não se altera nem se apaga pelo app.
do $$ begin
  begin
    update ecossistema.nota_emitidas set valor_centavos = 1;
    raise exception 'FALHOU: app alterou a nota';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from ecossistema.nota_emitidas;
    raise exception 'FALHOU: app apagou a nota';
  exception when insufficient_privilege then null;
  end;
end $$;

-- MEI não emite nota de produto; valor zero e CPF errado são recusados.
do $$ declare v_conta uuid := (select id from ecossistema.contas limit 1); begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, tipo, tomador, itens) values (
      v_conta, 'produto', '{"documento": "52998224725"}',
      '[{"descricao": "Shampoo", "quantidade": 1, "valor_unitario_centavos": 3000, "ncm": "33051000"}]');
    raise exception 'FALHOU: MEI emitiu nota de produto';
  exception when check_violation then null;
  end;
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens)
    values (v_conta, '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 0}]');
    raise exception 'FALHOU: aceitou nota de valor zero';
  exception when check_violation then null;
  end;
  begin
    insert into ecossistema.nota_emitidas (conta_id, tomador, itens)
    values (v_conta, '{"documento": "123"}', '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 100}]');
    raise exception 'FALHOU: aceitou CPF com 3 números';
  exception when check_violation then null;
  end;
end $$;

-- Teste grátis = uma nota só. A segunda é recusada até assinar.
do $$ begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens)
    values ((select id from ecossistema.contas limit 1), '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 5000}]');
    raise exception 'FALHOU: emitiu a segunda nota no teste';
  exception when check_violation then null;
  end;
end $$;

-- Guias e certificado: só leitura.
do $$ begin
  begin
    insert into ecossistema.nota_guias (conta_id, tipo, competencia, valor_centavos, vencimento)
    values ((select id from ecossistema.contas limit 1), 'das_mei', '2026-12-01', 8000, '2027-01-20');
    raise exception 'FALHOU: app criou guia';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Ainda na fila: não dá para cancelar.
do $$ begin
  begin
    perform ecossistema.nota_pedir_cancelamento((select id from ecossistema.nota_emitidas order by pedida_em limit 1), 'Cliente desistiu do serviço');
    raise exception 'FALHOU: cancelou nota que ainda não saiu';
  exception when check_violation then null;
  end;
end $$;
commit;

-- -------------------------------------------- servidor emite e gera guia -----
begin;
set local role service_role;
update ecossistema.nota_emitidas set situacao = 'autorizada', numero = '1', autorizada_em = now() where id = :'nota1';
insert into ecossistema.nota_guias (conta_id, tipo, competencia, valor_centavos, vencimento)
values (:'salao', 'das_mei', '2026-12-01', 8105, '2027-01-20');
commit;

-- --------------------------------- MEI compra um pacote de 10 notas -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
select id as pacote from ecossistema.nota_pedir_pacote(:'salao') \gset
do $$ begin
  if (select notas from ecossistema.nota_pacotes where origem = 'compra') <> 10
     or (select valor_centavos from ecossistema.nota_pacotes where origem = 'compra') <> 2990 then
    raise exception 'FALHOU: pacote não é de 10 notas por R$ 29,90';
  end if;
end $$;
-- Dois toques no botão: o mesmo pacote, sem segunda cobrança.
select id as pacote2 from ecossistema.nota_pedir_pacote(:'salao') \gset
select :'pacote' = :'pacote2' as mesmo \gset
\if :mesmo
\else
  select 1 / 0 as "FALHOU: segundo toque criou outro pacote";
\endif
-- Pacote esperando pagamento não entra no saldo.
do $$ begin
  if ecossistema.nota_saldo((select id from ecossistema.contas limit 1)) <> 0 then
    raise exception 'FALHOU: pacote sem pagar entrou no saldo';
  end if;
end $$;
commit;

-- O Asaas avisa que foi pago (função asaas-aviso, com a chave de serviço).
begin;
set local role service_role;
update ecossistema.nota_pacotes set asaas_cobranca_id = 'pay_teste_1', link_pagamento = 'https://sandbox.asaas.com/i/teste'
where id = :'pacote';
select ecossistema.nota_pacote_pago('pay_teste_1', 2990);
select ecossistema.nota_pacote_pago('pay_teste_1', 2990); -- aviso repetido não muda nada
do $$ begin
  if (select situacao from ecossistema.assinaturas where produto = 'nota' and conta_id =
      (select conta_id from ecossistema.nota_pacotes where asaas_cobranca_id = 'pay_teste_1')) <> 'ativa' then
    raise exception 'FALHOU: compra não ativou o Nota';
  end if;
  if ecossistema_privado.nota_saldo((select conta_id from ecossistema.nota_pacotes where asaas_cobranca_id = 'pay_teste_1')) <> 10 then
    raise exception 'FALHOU: saldo depois da compra não é 10 (1 grátis usada + 10)';
  end if;
  if ecossistema.nota_pacote_pago('pay_que_nao_existe', 2990) is not null then
    raise exception 'FALHOU: cobrança desconhecida achou pacote';
  end if;
end $$;
commit;

-- -------------------------------- MEI usa o saldo: cada nota desconta uma -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
insert into ecossistema.nota_emitidas (conta_id, itens)
select :'salao', '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 5000}]'
from generate_series(1, 5);
do $$ begin
  if ecossistema.nota_saldo((select id from ecossistema.contas limit 1)) <> 5 then
    raise exception 'FALHOU: 5 notas não descontaram 5 do saldo';
  end if;
  if exists (select 1 from ecossistema.nota_emitidas where extra) then raise exception 'FALHOU: nota marcada como extra'; end if;
end $$;
commit;

-- ---------------------------------------------- ajudante (funcionária) -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'A', true);

do $$ begin
  if (select count(*) from ecossistema.nota_emitidas) <> 6 then raise exception 'FALHOU: ajudante não vê as notas da conta'; end if;
  if (select count(*) from ecossistema.nota_guias) <> 1 then raise exception 'FALHOU: ajudante não vê a guia'; end if;
end $$;

-- Ajudante emite nota, mas não cancela nem muda os dados da empresa.
insert into ecossistema.nota_emitidas (conta_id, itens)
values (:'salao', '[{"descricao": "Escova", "quantidade": 1, "valor_unitario_centavos": 4000}]');
do $$ begin
  begin
    perform ecossistema.nota_pedir_cancelamento(
      (select id from ecossistema.nota_emitidas where situacao = 'autorizada'), 'Cliente desistiu do serviço');
    raise exception 'FALHOU: ajudante cancelou nota';
  exception when insufficient_privilege then null;
  end;
  update ecossistema.nota_empresas set inscricao_municipal = '999';
  if (select inscricao_municipal from ecossistema.nota_empresas) is not null then
    raise exception 'FALHOU: ajudante mudou os dados da empresa';
  end if;
end $$;
commit;

-- --------------------------------------------------- MEI pede cancelamento -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
do $$ begin
  begin
    perform ecossistema.nota_pedir_cancelamento((select id from ecossistema.nota_emitidas where situacao = 'autorizada'), 'errei');
    raise exception 'FALHOU: aceitou motivo curto';
  exception when check_violation then null;
  end;
end $$;
select ecossistema.nota_pedir_cancelamento(:'nota1', 'Valor digitado errado, vou emitir outra');
do $$ begin
  if (select situacao from ecossistema.nota_emitidas where numero = '1') <> 'cancelando' then
    raise exception 'FALHOU: pedido de cancelamento não registrado';
  end if;
end $$;
commit;

-- ------------------------------------------- empresa do Simples (plano Empresa) -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'E', true);
select ecossistema.criar_conta('Loja da Elisa Ltda', '33.444.555/0001-66', array['nota']::ecossistema.produto[]) as loja \gset
select ecossistema.nota_comecar(:'loja', 'simples');

insert into ecossistema.nota_emitidas (conta_id, tipo, tomador, itens) values (
  :'loja', 'produto', '{"nome": "Cliente", "documento": "52998224725"}',
  '[{"descricao": "Shampoo", "quantidade": 3, "valor_unitario_centavos": 2990, "ncm": "33051000"}]');

do $$ begin
  if (select plano from ecossistema.assinaturas where produto = 'nota') <> 'empresa' then
    raise exception 'FALHOU: Simples não ficou no plano empresa';
  end if;
  if (select valor_centavos from ecossistema.nota_emitidas) <> 8970 then raise exception 'FALHOU: nota de produto com valor errado'; end if;
  -- Não vê nada do salão.
  if (select count(*) from ecossistema.nota_clientes) <> 0 then raise exception 'FALHOU: vê clientes de outra empresa'; end if;
  if (select count(*) from ecossistema.nota_guias) <> 0 then raise exception 'FALHOU: vê guias de outra empresa'; end if;
end $$;

-- Produto sem NCM é recusado.
do $$ begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, tipo, tomador, itens) values (
      (select id from ecossistema.contas limit 1), 'produto', '{"documento": "52998224725"}',
      '[{"descricao": "Shampoo", "quantidade": 1, "valor_unitario_centavos": 2990}]');
    raise exception 'FALHOU: produto sem NCM';
  exception when check_violation then null;
  end;
end $$;
commit;

-- --------------------------------------------------------- alguém de fora -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Z', true);
select set_config('teste.salao', :'salao', true);
do $$ begin
  if (select count(*) from ecossistema.nota_emitidas) <> 0 then raise exception 'FALHOU: estranho vê notas'; end if;
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens)
    values (current_setting('teste.salao')::uuid, '[{"descricao": "x x", "quantidade": 1, "valor_unitario_centavos": 1}]');
    raise exception 'FALHOU: estranho pediu nota em empresa alheia';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- Estranho não liga o Nota no salão, mesmo sabendo o id da conta.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Z', true);
select set_config('teste.salao', :'salao', true);
do $$ begin
  begin
    perform ecossistema.nota_comecar(current_setting('teste.salao')::uuid, 'mei');
    raise exception 'FALHOU: estranho ligou o Nota no salão';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

-- --------------------------------------------- assinatura cancelada -----
begin;
set local role service_role;
update ecossistema.assinaturas set situacao = 'cancelada' where conta_id = :'salao' and produto = 'nota';
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
do $$ begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens)
    values ((select conta_id from ecossistema.nota_empresas limit 1), '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 5000}]');
    raise exception 'FALHOU: emitiu com assinatura cancelada';
  exception when check_violation then null;
  end;
end $$;
commit;
