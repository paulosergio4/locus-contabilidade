-- =============================================================================
-- Testes dos pacotes de notas do Lócus Nota (migração 20261224120000_ecossistema_nota_pacotes).
-- Roda depois dos outros testes do Nota, no mesmo banco, com uma empresa nova só dele.
-- Pessoas: P = pintor MEI (dono) · F = funcionário dele · Z = alguém de fora.
-- =============================================================================
\set P '00000000-0000-0000-0000-00000000bb01'
\set F '00000000-0000-0000-0000-00000000bb02'
\set Z '00000000-0000-0000-0000-00000000aa04'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'P', 'pedro@pintor.test', '{"nome": "Pedro"}'),
  (:'F', 'fabio@pintor.test', '{"nome": "Fábio"}');

-- ------------------------------------------- liga o Nota e usa a nota grátis -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
select ecossistema.criar_conta('Pedro Pinturas', '44.555.666/0001-77', array['nota']::ecossistema.produto[]) as pintor \gset
select ecossistema.nota_comecar(:'pintor', 'mei');
insert into ecossistema.conta_membros (conta_id, usuario_id, papel) values (:'pintor', :'F', 'funcionario');
insert into ecossistema.nota_emitidas (conta_id, itens)
values (:'pintor', '[{"descricao": "Pintura de parede", "quantidade": 1, "valor_unitario_centavos": 30000}]')
returning id as gratis \gset

-- Sem saldo, a próxima nota é recusada com o aviso de comprar.
do $$ begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens)
    values ((select id from ecossistema.contas where documento = '44555666000177'),
            '[{"descricao": "Pintura de portão", "quantidade": 1, "valor_unitario_centavos": 20000}]');
    raise exception 'FALHOU: emitiu sem saldo';
  exception when check_violation then
    if sqlerrm not like 'Suas notas acabaram%' then raise exception 'FALHOU: aviso errado sem saldo: %', sqlerrm; end if;
  end;
end $$;

-- O app não cria nem muda pacote direto (só pela função, e quem paga é o servidor).
do $$ begin
  begin
    insert into ecossistema.nota_pacotes (conta_id, notas, situacao)
    values ((select id from ecossistema.contas where documento = '44555666000177'), 100, 'pago');
    raise exception 'FALHOU: app criou pacote pago';
  exception when insufficient_privilege then null;
  end;
  begin
    perform ecossistema.nota_pacote_pago('qualquer', 2990);
    raise exception 'FALHOU: app marcou pacote como pago';
  exception when insufficient_privilege then null;
  end;
end $$;
do $$ begin
  begin
    update ecossistema.nota_pacotes set situacao = 'pago';
    raise exception 'FALHOU: app mudou a situação do pacote';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- Nota recusada pela prefeitura devolve a nota ao saldo.
begin;
set local role service_role;
update ecossistema.nota_emitidas set situacao = 'recusada', motivo_recusa = 'Código de serviço inválido' where id = :'gratis';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
do $$ begin
  if ecossistema.nota_saldo((select id from ecossistema.contas where documento = '44555666000177')) <> 1 then
    raise exception 'FALHOU: nota recusada não devolveu o saldo';
  end if;
end $$;
commit;

-- ------------------------------------------------ quem pode comprar -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'F', true);
select set_config('teste.pintor', :'pintor', true);
do $$ begin
  -- Funcionário vê o saldo, mas não compra.
  if ecossistema.nota_saldo(current_setting('teste.pintor')::uuid) <> 1 then
    raise exception 'FALHOU: funcionário não vê o saldo';
  end if;
  begin
    perform ecossistema.nota_pedir_pacote(current_setting('teste.pintor')::uuid);
    raise exception 'FALHOU: funcionário comprou pacote';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Z', true);
select set_config('teste.pintor', :'pintor', true);
do $$ begin
  if (select count(*) from ecossistema.nota_pacotes where conta_id = current_setting('teste.pintor')::uuid) <> 0 then
    raise exception 'FALHOU: estranho vê os pacotes';
  end if;
  begin
    perform ecossistema.nota_saldo(current_setting('teste.pintor')::uuid);
    raise exception 'FALHOU: estranho viu o saldo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform ecossistema.nota_pedir_pacote(current_setting('teste.pintor')::uuid);
    raise exception 'FALHOU: estranho pediu pacote';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ----------------------------------- pagamento menor, devolução -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
select id as pacote from ecossistema.nota_pedir_pacote(:'pintor') \gset
commit;

begin;
set local role service_role;
update ecossistema.nota_pacotes set asaas_cobranca_id = 'pay_pintor_1' where id = :'pacote';
do $$ begin
  begin
    perform ecossistema.nota_pacote_pago('pay_pintor_1', 1000);
    raise exception 'FALHOU: aceitou pagamento menor que o pacote';
  exception when check_violation then null;
  end;
end $$;
select ecossistema.nota_pacote_pago('pay_pintor_1', 2990);
do $$ begin
  if ecossistema_privado.nota_saldo((select conta_id from ecossistema.nota_pacotes where asaas_cobranca_id = 'pay_pintor_1')) <> 11 then
    raise exception 'FALHOU: saldo depois da compra não é 11';
  end if;
end $$;
-- Depois de pago, o próximo pedido cria um pacote novo (não reaproveita o pago).
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
select id as pacote2 from ecossistema.nota_pedir_pacote(:'pintor') \gset
select :'pacote' <> :'pacote2' as novo \gset
\if :novo
\else
  select 1 / 0 as "FALHOU: pedido depois de pago reaproveitou o pacote pago";
\endif
commit;

-- Pacote de 50 para quem emite mais; tipo que não existe é recusado.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
select set_config('teste.pintor', :'pintor', true);
do $$
declare v ecossistema.nota_pacotes;
begin
  v := ecossistema.nota_pedir_pacote(current_setting('teste.pintor')::uuid, '50');
  if v.notas <> 50 or v.valor_centavos <> 7990 then
    raise exception 'FALHOU: pacote maior não é de 50 notas por R$ 79,90';
  end if;
  if (ecossistema.nota_pedir_pacote(current_setting('teste.pintor')::uuid, '10')).id = v.id then
    raise exception 'FALHOU: pacote de 10 reaproveitou o de 50';
  end if;
  begin
    perform ecossistema.nota_pedir_pacote(current_setting('teste.pintor')::uuid, '1000');
    raise exception 'FALHOU: aceitou pacote que não existe';
  exception when check_violation then null;
  end;
end $$;
commit;

-- Dinheiro devolvido: o pacote sai do saldo.
begin;
set local role service_role;
select ecossistema.nota_pacote_cancelado('pay_pintor_1');
do $$ begin
  if ecossistema_privado.nota_saldo((select conta_id from ecossistema.nota_pacotes where asaas_cobranca_id = 'pay_pintor_1')) <> 1 then
    raise exception 'FALHOU: pacote devolvido continuou no saldo';
  end if;
end $$;
commit;
