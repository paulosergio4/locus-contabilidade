-- =============================================================================
-- Testes do emissor do Lócus Nota (migração 20261213000000_ecossistema_nota_emissor).
-- Roda depois de ecossistema-nota.sql, no mesmo banco (usa o salão da Mari de lá).
-- Confere: o que o usuário locus_emissor pode e não pode fazer, que ninguém do app
-- chega no cofre, e que o PDF da nota só abre para quem é da empresa.
-- =============================================================================
\set M '00000000-0000-0000-0000-00000000aa01'
\set Z '00000000-0000-0000-0000-00000000aa04'

-- Só no banco de teste: deixa o usuário do teste "virar" o emissor.
grant locus_emissor to current_user;

select id as salao from ecossistema.contas where documento = '22333444000155' \gset

-- Nota nova na fila, pedida pela Mari (a assinatura foi cancelada no teste anterior; reativa).
begin;
set local role service_role;
update ecossistema.assinaturas set situacao = 'ativa' where conta_id = :'salao' and produto = 'nota';
commit;
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
insert into ecossistema.nota_emitidas (conta_id, itens)
values (:'salao', '[{"descricao": "Escova", "quantidade": 1, "valor_unitario_centavos": 4000}]')
returning id as nota \gset

-- O app não escreve a hora do envio.
do $$ begin
  begin
    insert into ecossistema.nota_emitidas (conta_id, itens, enviada_em)
    values ((select id from ecossistema.contas limit 1), '[{"descricao": "x x", "quantidade": 1, "valor_unitario_centavos": 1}]', now());
    raise exception 'FALHOU: app gravou enviada_em';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ------------------------------------------------------- o emissor trabalha -----
begin;
set local role locus_emissor;
select set_config('teste.nota', :'nota', true);

-- Pega da fila do mesmo jeito que ecossistema/emissor/js/banco.js.
with escolhida as (
  select id from ecossistema.nota_emitidas
  where situacao = 'na_fila' and provedor_ref is null
  order by pedida_em limit 1 for update skip locked
)
update ecossistema.nota_emitidas n set provedor_ref = 'reservando', enviada_em = now()
from escolhida where n.id = escolhida.id;

do $$ begin
  if not exists (select 1 from ecossistema.nota_emitidas where provedor_ref = 'reservando') then
    raise exception 'FALHOU: emissor não pegou nota da fila';
  end if;
  -- Numeração da DPS: começa em 1 e não repete.
  if ecossistema_privado.nota_proximo_dps('22333444000155', '900') <> 1
     or ecossistema_privado.nota_proximo_dps('22333444000155', '900') <> 2
     or ecossistema_privado.nota_proximo_dps('22333444000155', '1') <> 1 then
    raise exception 'FALHOU: numeração da DPS errada';
  end if;
end $$;

-- Grava o resultado, o cofre, uma pendência e lê os tributos.
update ecossistema.nota_emitidas
set situacao = 'autorizada', numero = '1', chave = repeat('1', 50),
    link_pdf = current_setting('teste.nota') || '.pdf', autorizada_em = now()
where id = current_setting('teste.nota')::uuid;
insert into ecossistema_privado.nota_certificados_cofre (conta_id, cnpj, pfx_cifrado, senha_cifrada)
select id, documento, 'cifrado', 'cifrado' from ecossistema.contas where documento = '22333444000155';
insert into ecossistema_privado.nota_pendentes (id, conta_id, conteudo)
select 'emission:DPS1', id, '{"kind": "emission"}' from ecossistema.contas where documento = '22333444000155';
select count(*) from ecossistema_privado.nota_empresa_tributos;

-- O emissor não apaga notas nem lê os perfis das pessoas.
do $$ begin
  begin
    delete from ecossistema.nota_emitidas;
    raise exception 'FALHOU: emissor apagou nota';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from ecossistema.perfis;
    raise exception 'FALHOU: emissor leu perfis';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

-- ------------------------------------------- o app não chega no cofre -----
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
do $$
declare
  t text;
begin
  foreach t in array array['nota_certificados_cofre', 'nota_pendentes', 'nota_dps_numero', 'nota_empresa_tributos'] loop
    begin
      execute format('select 1 from ecossistema_privado.%I', t);
      raise exception 'FALHOU: dona da empresa leu ecossistema_privado.%', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform ecossistema_privado.nota_proximo_dps('22333444000155', '900');
    raise exception 'FALHOU: app pegou número de DPS';
  exception when insufficient_privilege then null;
  end;
  -- Ela vê a nota autorizada (só leitura), mas não o cofre.
  if (select situacao from ecossistema.nota_emitidas where chave = repeat('1', 50)) <> 'autorizada' then
    raise exception 'FALHOU: dona não vê a nota autorizada';
  end if;
end $$;
commit;

-- ----------------------------------------- PDF e XML no bucket "notas" -----
insert into storage.objects (bucket_id, name) values ('notas', :'salao' || '/' || :'nota' || '.pdf');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'M', true);
do $$ begin
  if (select count(*) from storage.objects where bucket_id = 'notas') <> 1 then
    raise exception 'FALHOU: dona da empresa não vê o PDF da nota';
  end if;
  begin
    insert into storage.objects (bucket_id, name)
    values ('notas', (select id from ecossistema.contas limit 1) || '/falsa.pdf');
    raise exception 'FALHOU: app gravou PDF de nota';
  exception when insufficient_privilege then null;
  end;
end $$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', :'Z', true);
do $$ begin
  if (select count(*) from storage.objects where bucket_id = 'notas') <> 0 then
    raise exception 'FALHOU: estranho vê o PDF da nota do salão';
  end if;
end $$;
commit;
