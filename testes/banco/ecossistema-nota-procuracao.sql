-- =============================================================================
-- Testes da emissão por procuração (migração ..._ecossistema_nota_procuracao).
-- Roda depois de ecossistema-nota-emissor.sql, no mesmo banco (usa o salão da Mari).
-- M = dona do salão · A = ajudante dela (não é gestora) · Z = alguém de fora.
-- =============================================================================
\set M '00000000-0000-0000-0000-00000000aa01'
\set A '00000000-0000-0000-0000-00000000aa03'
\set Z '00000000-0000-0000-0000-00000000aa04'

select id as salao from ecossistema.contas where documento = '22333444000155' \gset

-- Sem procuradora cadastrada, o app não recebe nada.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
do $$ begin
  if exists (select 1 from ecossistema.nota_procuradora()) then
    raise exception 'FALHOU: procuradora apareceu sem estar cadastrada';
  end if;
end $$;
commit;

-- O emissor guarda o certificado da procuradora.
begin;
set local role locus_emissor;
insert into ecossistema_privado.nota_procuradora_cofre (documento, titular, valido_ate, pfx_cifrado, senha_cifrada)
values ('11222333000181', 'LOCUS TECNOLOGIA LTDA', now() + interval '1 year', 'cifrado', 'cifrado');
commit;

-- A dona vê só o nome e o documento, nunca o certificado.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
select set_config('teste.salao', :'salao', true);
do $$ begin
  if (select documento from ecossistema.nota_procuradora()) <> '11222333000181' then
    raise exception 'FALHOU: dona não vê o documento da procuradora';
  end if;
  begin
    perform 1 from ecossistema_privado.nota_procuradora_cofre;
    raise exception 'FALHOU: dona leu o cofre da procuradora';
  exception when insufficient_privilege then null;
  end;
  -- Avisa que autorizou.
  if ecossistema.nota_informar_procuracao(current_setting('teste.salao')::uuid) <> 'informada' then
    raise exception 'FALHOU: procuração não ficou informada';
  end if;
  if (select situacao from ecossistema.nota_procuracoes where conta_id = current_setting('teste.salao')::uuid)
     <> 'informada' then
    raise exception 'FALHOU: dona não vê a situação da procuração';
  end if;
  -- Não muda a situação direto: só pela função.
  begin
    update ecossistema.nota_procuracoes set situacao = 'confirmada';
    raise exception 'FALHOU: dona confirmou a procuração sozinha';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- A ajudante vê, mas não autoriza; alguém de fora nem vê.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'A', true);
select set_config('teste.salao', :'salao', true);
do $$ begin
  if not exists (select 1 from ecossistema.nota_procuracoes where conta_id = current_setting('teste.salao')::uuid) then
    raise exception 'FALHOU: ajudante não vê a procuração';
  end if;
  begin
    perform ecossistema.nota_informar_procuracao(current_setting('teste.salao')::uuid);
    raise exception 'FALHOU: ajudante autorizou a Lócus';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Z', true);
select set_config('teste.salao', :'salao', true);
do $$ begin
  if exists (select 1 from ecossistema.nota_procuracoes) then
    raise exception 'FALHOU: estranho vê a procuração do salão';
  end if;
  begin
    perform ecossistema.nota_informar_procuracao(current_setting('teste.salao')::uuid);
    raise exception 'FALHOU: estranho autorizou a Lócus pelo salão';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- O emissor confirma; avisar de novo não volta para "informada".
begin;
set local role locus_emissor;
update ecossistema.nota_procuracoes set situacao = 'confirmada', confirmada_em = now() where conta_id = :'salao';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
select set_config('teste.salao', :'salao', true);
do $$ begin
  if ecossistema.nota_informar_procuracao(current_setting('teste.salao')::uuid) <> 'confirmada' then
    raise exception 'FALHOU: procuração confirmada voltou para informada';
  end if;
end $$;
commit;
