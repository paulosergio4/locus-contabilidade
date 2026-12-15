-- =============================================================================
-- Testes do banco do Ecossistema Lócus (Lócus Ponto).
-- Cada bloco entra como uma pessoa e confere o que ela pode e o que não pode.
-- Um teste que falha interrompe tudo com a mensagem "FALHOU: ...".
-- Pessoas: D = dono da empresa 1 · F = funcionário da empresa 1 ·
--          G = funcionário 2 da empresa 1 · X = dono da empresa 2.
-- =============================================================================
\set D '00000000-0000-0000-0000-0000000000d1'
\set F '00000000-0000-0000-0000-0000000000f1'
\set G '00000000-0000-0000-0000-0000000000f2'
\set X '00000000-0000-0000-0000-0000000000c1'

insert into auth.users (id, email, raw_user_meta_data) values
  (:'D', 'dona@padaria.test', '{"nome": "Dona"}'),
  (:'F', 'fabio@padaria.test', '{"nome": "Fábio"}'),
  (:'G', 'gina@padaria.test', '{"nome": "Gina"}'),
  (:'X', 'xavier@mercado.test', '{"nome": "Xavier"}');

-- ------------------------------------------------------- dona cria conta -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'D', true);

select ecossistema.criar_conta('Padaria Um Ltda', '11.111.111/0001-11') as conta1 \gset

do $$ begin
  if (select count(*) from ecossistema.contas) <> 1 then raise exception 'FALHOU: dona não vê a conta criada'; end if;
  if (select papel from ecossistema.conta_membros where usuario_id = auth.uid()) <> 'dono' then
    raise exception 'FALHOU: quem cria a conta não virou dono';
  end if;
  if (select situacao from ecossistema.assinaturas) <> 'teste' then raise exception 'FALHOU: assinatura não começou em teste'; end if;
  if (select documento from ecossistema.contas) <> '11111111000111' then raise exception 'FALHOU: CNPJ não foi limpo'; end if;
end $$;

-- Dona não muda a própria assinatura.
do $$ begin
  begin
    update ecossistema.assinaturas set situacao = 'ativa';
    raise exception 'FALHOU: dona mudou a assinatura';
  exception when insufficient_privilege then null;
  end;
end $$;

insert into ecossistema.ponto_configuracoes (conta_id, latitude, longitude, raio_metros)
values (:'conta1', -19.2247, -45.0035, 200);
insert into ecossistema.ponto_escalas (conta_id, nome, entrada, saida) values (:'conta1', 'Comercial', '08:00', '17:00')
returning id as escala1 \gset
insert into ecossistema.ponto_funcionarios (conta_id, usuario_id, nome, cpf, escala_id) values
  (:'conta1', :'F', 'Fábio Souza', '12345678901', :'escala1'),
  (:'conta1', :'G', 'Gina Lima', '98765432100', :'escala1');

do $$ begin
  if (select count(*) from ecossistema.conta_membros) <> 3 then raise exception 'FALHOU: funcionários não entraram na conta'; end if;
end $$;
commit;

-- ------------------------------------------------- funcionário bate ponto -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'F', true);

-- Dentro da área (na porta da empresa) e fora dela (uns 2 km).
select nsr as nsr1, hash as hash1, fora_da_area as fora1
from ecossistema.bater_ponto(:'conta1', -19.2248, -45.0036, 10) \gset
select nsr as nsr2, hash_anterior as anterior2, fora_da_area as fora2
from ecossistema.bater_ponto(:'conta1', -19.2400, -45.0200, 10) \gset

\if :fora1
  do $$ begin raise exception 'FALHOU: batida na porta marcada fora da área'; end $$;
\endif
do $$ begin
  if (select count(*) from ecossistema.ponto_marcacoes) <> 2 then raise exception 'FALHOU: funcionário não vê as próprias batidas'; end if;
  if (select count(*) from ecossistema.ponto_funcionarios) <> 1 then raise exception 'FALHOU: funcionário vê colegas'; end if;
  if (select count(*) from ecossistema.ponto_configuracoes) <> 1 then raise exception 'FALHOU: funcionário não vê a configuração'; end if;
end $$;

-- Batida não é inserida direto, nem alterada, nem apagada.
do $$ begin
  begin
    insert into ecossistema.ponto_marcacoes (conta_id, funcionario_id, nsr, origem, hash_anterior, hash)
    select conta_id, id, 99, 'celular', '', 'x' from ecossistema.ponto_funcionarios;
    raise exception 'FALHOU: funcionário inseriu batida direto';
  exception when insufficient_privilege then null;
  end;
  begin
    update ecossistema.ponto_marcacoes set marcado_em = now() - interval '1 hour';
    raise exception 'FALHOU: funcionário alterou batida';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Pede ajuste para si; não decide o próprio ajuste.
insert into ecossistema.ponto_ajustes (conta_id, funcionario_id, tipo, horario, motivo)
select conta_id, id, 'incluir', now() - interval '4 hours', 'Esqueci de bater a entrada'
from ecossistema.ponto_funcionarios
returning id as ajuste1 \gset

do $$ begin
  begin
    perform ecossistema.decidir_ajuste((select id from ecossistema.ponto_ajustes limit 1), true);
    raise exception 'FALHOU: funcionário aprovou o próprio ajuste';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

\if :fora2
\else
  do $$ begin raise exception 'FALHOU: batida a 2 km não foi marcada fora da área'; end $$;
\endif

do $$ begin
  if (select count(distinct nsr) from ecossistema.ponto_marcacoes) <> 2 then raise exception 'FALHOU: NSR repetido'; end if;
end $$;
select (:'anterior2' = :'hash1') as encadeado \gset
\if :encadeado
\else
  do $$ begin raise exception 'FALHOU: hash não está encadeado com a batida anterior'; end $$;
\endif

-- Nem o dono do banco altera ou apaga batida.
do $$ begin
  begin
    delete from ecossistema.ponto_marcacoes;
    raise exception 'FALHOU: batida foi apagada';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ---------------------------------------------------- colega não vê nada -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'G', true);
do $$ begin
  if (select count(*) from ecossistema.ponto_marcacoes) <> 0 then raise exception 'FALHOU: colega vê batidas de outro'; end if;
  if (select count(*) from ecossistema.ponto_ajustes) <> 0 then raise exception 'FALHOU: colega vê ajuste de outro'; end if;
end $$;
-- Não pede ajuste em nome do colega.
do $$ begin
  begin
    insert into ecossistema.ponto_ajustes (conta_id, funcionario_id, tipo, horario, motivo)
    select conta_id, funcionario_id, 'incluir', now(), 'Tentando ajustar o outro' from ecossistema.ponto_marcacoes;
    insert into ecossistema.ponto_ajustes (conta_id, funcionario_id, tipo, horario, motivo)
    values (
      (select conta_id from ecossistema.ponto_funcionarios limit 1),
      (select id from ecossistema.ponto_funcionarios where usuario_id is distinct from auth.uid() limit 1),
      'incluir', now(), 'Tentando ajustar o outro'
    );
    raise exception 'FALHOU: colega pediu ajuste pelo outro';
  exception when insufficient_privilege or not_null_violation then null;
  end;
end $$;
commit;

-- ------------------------------------------------------- dona decide -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'D', true);
do $$ begin
  if (select count(*) from ecossistema.ponto_marcacoes) <> 2 then raise exception 'FALHOU: dona não vê as batidas'; end if;
  if (select count(*) from ecossistema.ponto_funcionarios) <> 2 then raise exception 'FALHOU: dona não vê os funcionários'; end if;
end $$;
select situacao as decisao from ecossistema.decidir_ajuste(:'ajuste1', true) \gset
do $$ begin
  if (select situacao from ecossistema.ponto_ajustes) <> 'aprovado' then raise exception 'FALHOU: ajuste não foi aprovado'; end if;
  begin
    perform ecossistema.decidir_ajuste((select id from ecossistema.ponto_ajustes limit 1), false);
    raise exception 'FALHOU: ajuste decidido duas vezes';
  exception when invalid_parameter_value then null;
  end;
end $$;
commit;

-- ----------------------------------------------- outra empresa não vê -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'X', true);
select ecossistema.criar_conta('Mercado Dois Ltda', '22222222000122', array['ponto', 'nota']::ecossistema.produto[]) as conta2 \gset
do $$ begin
  if (select count(*) from ecossistema.contas) <> 1 then raise exception 'FALHOU: dono vê conta de outra empresa'; end if;
  if (select count(*) from ecossistema.assinaturas) <> 2 then raise exception 'FALHOU: assinaturas de ponto e nota não criadas'; end if;
  if (select count(*) from ecossistema.ponto_marcacoes) <> 0 then raise exception 'FALHOU: vê batidas de outra empresa'; end if;
  if (select count(*) from ecossistema.perfis) <> 1 then raise exception 'FALHOU: vê pessoas de outra empresa'; end if;
end $$;
-- Não cadastra funcionário na empresa dos outros.
do $$ begin
  begin
    insert into ecossistema.ponto_funcionarios (conta_id, nome, cpf)
    select id, 'Intruso', '11122233344' from ecossistema.contas where false
    union all select '00000000-0000-0000-0000-000000000000'::uuid, 'Intruso', '11122233344';
    raise exception 'FALHOU: cadastrou funcionário em conta alheia';
  exception when insufficient_privilege then null;
  end;
end $$;
-- Não bate ponto em empresa onde não trabalha.
do $$ begin
  begin
    perform ecossistema.bater_ponto((select conta_id from ecossistema.conta_membros where usuario_id <> auth.uid() limit 1));
    perform ecossistema.bater_ponto('00000000-0000-0000-0000-000000000000');
    raise exception 'FALHOU: bateu ponto em empresa alheia';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- -------------------------------------------------- visitante sem login -----
begin;
set local role anon;
do $$ begin
  begin
    perform count(*) from ecossistema.contas;
    raise exception 'FALHOU: visitante leu contas';
  exception when insufficient_privilege then null;
  end;
  begin
    perform ecossistema.criar_conta('Golpe Ltda', '33333333000133');
    raise exception 'FALHOU: visitante criou conta';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ------------------------------------------------- convite por código -----
\set N '00000000-0000-0000-0000-0000000000f3'
insert into auth.users (id, email, raw_user_meta_data) values (:'N', 'nina@padaria.test', '{"nome": "Nina"}');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'D', true);
insert into ecossistema.ponto_funcionarios (conta_id, nome, cpf) values (:'conta1', 'Nina Alves', '55566677788')
returning convite_codigo as codigo \gset
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'N', true);
do $$ begin
  begin
    perform ecossistema.aceitar_convite('ZZZZZZZZ');
    raise exception 'FALHOU: código errado foi aceito';
  exception when invalid_parameter_value then null;
  end;
end $$;
select ecossistema.aceitar_convite(lower(:'codigo')) = :'conta1' as aceito \gset
\if :aceito
\else
  do $$ begin raise exception 'FALHOU: convite não devolveu a conta certa'; end $$;
\endif
do $$ begin
  if (select count(*) from ecossistema.ponto_funcionarios) <> 1 then raise exception 'FALHOU: Nina não se vê como funcionária'; end if;
  if (select convite_codigo from ecossistema.ponto_funcionarios) is not null then raise exception 'FALHOU: código não foi apagado'; end if;
end $$;
select nsr as nsr_nina from ecossistema.bater_ponto(:'conta1') \gset
commit;

-- Código usado não serve de novo.
select set_config('teste.codigo', :'codigo', false);
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'X', true);
do $$ begin
  begin
    perform ecossistema.aceitar_convite(current_setting('teste.codigo', true));
    raise exception 'FALHOU: código usado aceito de novo';
  exception when invalid_parameter_value then null;
  end;
end $$;
commit;

-- ------------------------------------------------- espelho assinado -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'F', true);
select hash as hash_espelho from ecossistema.assinar_espelho(:'conta1', date_trunc('month', current_date)::date, '{"trabalhado": 480}') \gset
do $$ begin
  begin
    perform ecossistema.assinar_espelho((select conta_id from ecossistema.ponto_funcionarios limit 1), date_trunc('month', current_date)::date, '{}');
    raise exception 'FALHOU: assinou o mesmo mês duas vezes';
  exception when unique_violation then null;
  end;
  begin
    perform ecossistema.assinar_espelho((select conta_id from ecossistema.ponto_funcionarios limit 1), (current_date + interval '2 months')::date, '{}');
    raise exception 'FALHOU: assinou mês que não começou';
  exception when invalid_parameter_value then null;
  end;
  begin
    update ecossistema.ponto_espelhos set totais = '{}';
    raise exception 'FALHOU: funcionário alterou espelho';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'G', true);
do $$ begin
  if (select count(*) from ecossistema.ponto_espelhos) <> 0 then raise exception 'FALHOU: colega vê espelho de outro'; end if;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'D', true);
do $$ begin
  if (select count(*) from ecossistema.ponto_espelhos) <> 1 then raise exception 'FALHOU: dona não vê o espelho assinado'; end if;
end $$;
commit;

do $$ begin
  begin
    delete from ecossistema.ponto_espelhos;
    raise exception 'FALHOU: espelho apagado';
  exception when insufficient_privilege then null;
  end;
end $$;

-- ------------------------------------------------------ CPF no login -----
-- 529.982.247-25 e 111.444.777-35 são CPFs de exemplo válidos.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000c0f1', 'ana@cpf.test', '{"nome": "Ana", "cpf": "529.982.247-25"}'),
  ('00000000-0000-0000-0000-00000000c0f2', 'beto@cpf.test', '{"nome": "Beto", "cpf": "52998224725"}'),
  ('00000000-0000-0000-0000-00000000c0f3', 'caio@cpf.test', '{"nome": "Caio", "cpf": "12345678900"}');
do $$ begin
  if (select cpf from ecossistema.perfis where email = 'ana@cpf.test') is distinct from '52998224725' then
    raise exception 'FALHOU: CPF do cadastro não foi guardado';
  end if;
  if (select cpf from ecossistema.perfis where email = 'beto@cpf.test') is not null then
    raise exception 'FALHOU: CPF repetido entrou em outro acesso';
  end if;
  if (select cpf from ecossistema.perfis where email = 'caio@cpf.test') is not null then
    raise exception 'FALHOU: CPF inválido foi guardado';
  end if;
end $$;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000c0f3', true);
do $$ begin
  begin
    perform ecossistema.definir_cpf('529.982.247-25');
    raise exception 'FALHOU: pegou o CPF de outra pessoa';
  exception when unique_violation then null;
  end;
  begin
    perform ecossistema.definir_cpf('111.111.111-11');
    raise exception 'FALHOU: aceitou CPF inválido';
  exception when invalid_parameter_value then null;
  end;
  perform ecossistema.definir_cpf('111.444.777-35');
  update ecossistema.perfis set nome = 'Caio S.' where id = auth.uid();
  if (select cpf from ecossistema.perfis where id = auth.uid()) <> '11144477735' then
    raise exception 'FALHOU: não guardou o CPF em Conta';
  end if;
  begin
    update ecossistema.perfis set cpf = '52998224725' where id = auth.uid();
    raise exception 'FALHOU: mudou o CPF direto na tabela';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ------------------------------------------------- RH vê e cuida da equipe -----
-- Gina vira RH da padaria: passa a ver o ponto de todos, como o gerente.
update ecossistema.conta_membros set papel = 'rh' where usuario_id = :'G';
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'G', true);
do $$ begin
  if not ecossistema_privado.eh_gestor((select conta_id from ecossistema.conta_membros where usuario_id = auth.uid())) then
    raise exception 'FALHOU: RH não é gestor da conta';
  end if;
  if (select count(*) from ecossistema.ponto_marcacoes) < 2 then raise exception 'FALHOU: RH não vê as batidas da equipe'; end if;
  if (select count(*) from ecossistema.contas) <> 1 then raise exception 'FALHOU: RH vê conta de outra empresa'; end if;
end $$;
commit;

-- --------------------------------------------------- mudar o cargo no app -----
select id as func_f from ecossistema.ponto_funcionarios where usuario_id = :'F' \gset
select id as func_g from ecossistema.ponto_funcionarios where usuario_id = :'G' \gset
insert into ecossistema.ponto_funcionarios (conta_id, usuario_id, nome, cpf)
values (:'conta1', :'D', 'Dona', '12312312387')
returning id as func_d \gset

-- Funcionário não muda cargo de ninguém.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'F', true);
select set_config('teste.func_g', :'func_g', true);
do $$ begin
  begin
    perform ecossistema.mudar_cargo(current_setting('teste.func_g')::uuid, 'funcionario');
    raise exception 'FALHOU: funcionário mudou cargo';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- Dona promove o Fábio a gerente e volta; não muda o próprio cargo nem aceita cargo inventado.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'D', true);
select set_config('teste.func_f', :'func_f', true);
select set_config('teste.func_d', :'func_d', true);
do $$ begin
  perform ecossistema.mudar_cargo(current_setting('teste.func_f')::uuid, 'gerente');
  if (select papel::text from ecossistema.conta_membros where usuario_id = '00000000-0000-0000-0000-0000000000f1') <> 'gerente' then
    raise exception 'FALHOU: dona não promoveu a gerente';
  end if;
  perform ecossistema.mudar_cargo(current_setting('teste.func_f')::uuid, 'funcionario');
  begin
    perform ecossistema.mudar_cargo(current_setting('teste.func_d')::uuid, 'rh');
    raise exception 'FALHOU: dona mudou o próprio cargo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform ecossistema.mudar_cargo(current_setting('teste.func_f')::uuid, 'dono');
    raise exception 'FALHOU: aceitou cargo dono';
  exception when invalid_parameter_value then null;
  end;
end $$;
commit;

-- RH não rebaixa a dona; outra empresa não mexe na equipe.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'G', true);
select set_config('teste.func_d', :'func_d', true);
do $$ begin
  begin
    perform ecossistema.mudar_cargo(current_setting('teste.func_d')::uuid, 'funcionario');
    raise exception 'FALHOU: RH mudou o cargo da dona';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'X', true);
select set_config('teste.func_f', :'func_f', true);
do $$ begin
  begin
    perform ecossistema.mudar_cargo(current_setting('teste.func_f')::uuid, 'gerente');
    raise exception 'FALHOU: outra empresa mudou cargo';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;
