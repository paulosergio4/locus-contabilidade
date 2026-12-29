-- =============================================================================
-- Testes da chave de lançamento do Lócus Nota (20261229001215_ecossistema_nota_lancamento.sql).
-- Roda antes dos outros testes do Nota: confere que, fechada, ninguém pede nota
-- (só a empresa do piloto) e, no fim, abre a emissão para os testes seguintes.
-- Pessoas: P = dona da empresa do piloto · Q = dona de outra empresa.
-- =============================================================================
\set P '00000000-0000-0000-0000-00000000ab01'
\set Q '00000000-0000-0000-0000-00000000ab02'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'P', 'piloto@lancamento.test', '{"nome": "Piloto"}'),
  (:'Q', 'outra@lancamento.test', '{"nome": "Outra"}');

-- Cada uma cria a própria empresa e liga o Nota.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
select ecossistema.criar_conta('Empresa Piloto', '11.444.777/0001-61', array['nota']::ecossistema.produto[]) as piloto \gset
select ecossistema.nota_comecar(:'piloto', 'mei');
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Q', true);
select ecossistema.criar_conta('Outra Empresa', '45.997.418/0001-53', array['nota']::ecossistema.produto[]) as outra \gset
select ecossistema.nota_comecar(:'outra', 'mei');
commit;

-- Fechada: o app lê a chave, e ninguém consegue pedir nota.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Q', true);
do $$ begin
  if (select emissao_aberta from ecossistema.nota_lancamento) then
    raise exception 'FALHOU: a emissão começou aberta';
  end if;
end $$;
select set_config('teste.outra', :'outra', true);
do $$ begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens)
    values (current_setting('teste.outra')::uuid,
            '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 5000}]');
    raise exception 'FALHOU: pediu nota com a emissão fechada';
  exception when check_violation then null;
  end;
  if ecossistema.nota_pode_emitir(current_setting('teste.outra')::uuid) then
    raise exception 'FALHOU: nota_pode_emitir disse sim com a emissão fechada';
  end if;
end $$;
-- Ninguém do app muda a chave nem a lista do piloto.
do $$ begin
  begin
    update ecossistema.nota_lancamento set emissao_aberta = true;
    if (select emissao_aberta from ecossistema.nota_lancamento) then
      raise exception 'FALHOU: o app abriu a emissão';
    end if;
  exception when insufficient_privilege then null;
  end;
  begin
    insert into ecossistema_privado.nota_testadores (conta_id) values (current_setting('teste.outra')::uuid);
    raise exception 'FALHOU: o app se colocou no piloto';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;

-- Empresa do piloto (o painel coloca): pode pedir mesmo com a emissão fechada.
insert into ecossistema_privado.nota_testadores (conta_id) values (:'piloto');
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
select set_config('teste.piloto', :'piloto', true);
do $$ begin
  if not ecossistema.nota_pode_emitir(current_setting('teste.piloto')::uuid) then
    raise exception 'FALHOU: empresa do piloto não pode emitir';
  end if;
end $$;
insert into ecossistema.nota_emitidas (conta_id, itens)
values (:'piloto', '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 5000}]');
rollback;

-- Lançamento: abre para todos (os próximos testes do Nota contam com isso).
update ecossistema.nota_lancamento set emissao_aberta = true;
-- Quem não é da empresa recebe sempre "não" (não descobre nada sobre ela).
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'P', true);
select set_config('teste.outra', :'outra', true);
do $$ begin
  if ecossistema.nota_pode_emitir(current_setting('teste.outra')::uuid) then
    raise exception 'FALHOU: nota_pode_emitir respondeu sobre empresa de outra pessoa';
  end if;
end $$;
rollback;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Q', true);
insert into ecossistema.nota_emitidas (conta_id, itens)
values (:'outra', '[{"descricao": "Corte", "quantidade": 1, "valor_unitario_centavos": 5000}]');
rollback;
