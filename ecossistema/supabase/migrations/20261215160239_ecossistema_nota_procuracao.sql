-- =============================================================================
-- Ecossistema · Lócus Nota: emissão por procuração
-- Decisão do Paulo (15/12/2026): o MEI quase nunca tem certificado digital. Em vez de
-- pedir um certificado a cada empresa, a Lócus Tecnologia tem UM certificado A1 e emite
-- como procuradora. Cada empresa autoriza a Lócus uma vez, na Receita Federal
-- (Portal de Serviços → Procurações → Nova Autorização, serviço da NFS-e).
-- Base: FAQ oficial da NFS-e, Assuntos 17.7, 28.2 e 28.6 (gov.br/nfse).
--
-- O que esta migração cria:
--   * cofre do certificado da procuradora (uma linha só; a chave fica no servidor);
--   * a situação da procuração de cada empresa (o app mostra; o emissor confirma);
--   * nota_procuradora(): nome e documento da procuradora, para o passo a passo do app;
--   * nota_informar_procuracao(): o dono ou gerente avisa que já autorizou.
-- Quem tiver certificado próprio (nota_certificados_cofre) continua usando o dele.
-- =============================================================================

-- Cofre do certificado da procuradora (Lócus Tecnologia; nos testes, pode ser um e-CPF).
create table ecossistema_privado.nota_procuradora_cofre (
  id boolean primary key default true check (id),
  documento text not null check (documento ~ '^([0-9]{11}|[0-9]{14})$'),
  titular text not null check (length(titular) between 2 and 200),
  valido_ate timestamptz not null,
  -- base64 de (iv 12 bytes | etiqueta 16 bytes | dados), AES-256-GCM, amarrado ao documento.
  pfx_cifrado text not null,
  senha_cifrada text not null,
  atualizado_em timestamptz not null default now()
);
comment on table ecossistema_privado.nota_procuradora_cofre is
  'Certificado A1 da procuradora (Lócus Tecnologia), que emite pelas empresas que deram procuração.';

-- Situação da procuração de cada empresa.
--   nao_feita  → ainda não autorizou (padrão);
--   informada  → o dono disse que autorizou; o emissor confirma na primeira nota;
--   confirmada → o governo aceitou uma nota emitida pela procuradora;
--   recusada   → o governo recusou por falta de procuração (erro E0718).
create type ecossistema.nota_procuracao_situacao as enum ('nao_feita', 'informada', 'confirmada', 'recusada');

create table ecossistema.nota_procuracoes (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  situacao ecossistema.nota_procuracao_situacao not null default 'nao_feita',
  informada_em timestamptz,
  confirmada_em timestamptz,
  atualizado_em timestamptz not null default now()
);
comment on table ecossistema.nota_procuracoes is
  'Se a empresa já autorizou a Lócus a emitir as notas dela (procuração eletrônica na Receita).';

-- Nome e documento da procuradora, para o cliente copiar no portal da Receita.
-- Só o que é público: nada do certificado sai daqui.
create or replace function ecossistema.nota_procuradora()
returns table (titular text, documento text)
language sql
stable
security definer
set search_path = ''
as $$
  select titular, documento from ecossistema_privado.nota_procuradora_cofre where id;
$$;

-- O dono ou gerente avisa que já fez a autorização na Receita.
create or replace function ecossistema.nota_informar_procuracao(p_conta uuid)
returns ecossistema.nota_procuracao_situacao
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_situacao ecossistema.nota_procuracao_situacao;
begin
  if not ecossistema_privado.eh_gestor(p_conta) then
    raise exception 'Só o dono ou o gerente pode autorizar a Lócus.' using errcode = 'insufficient_privilege';
  end if;
  insert into ecossistema.nota_procuracoes as p (conta_id, situacao, informada_em)
  values (p_conta, 'informada', now())
  on conflict (conta_id) do update
    -- Se o governo já confirmou, continua confirmada.
    set situacao = case when p.situacao = 'confirmada' then p.situacao else 'informada' end,
        informada_em = now(),
        atualizado_em = now()
  returning situacao into v_situacao;
  return v_situacao;
end;
$$;

-- ------------------------------------------------------------ acesso -----
alter table ecossistema_privado.nota_procuradora_cofre enable row level security;
alter table ecossistema.nota_procuracoes enable row level security;
revoke all on ecossistema_privado.nota_procuradora_cofre from public, anon, authenticated;
revoke all on ecossistema.nota_procuracoes from public, anon, authenticated;
revoke all on function ecossistema.nota_procuradora() from public, anon;
revoke all on function ecossistema.nota_informar_procuracao(uuid) from public, anon;

-- App: só lê a própria procuração e muda pela função acima.
grant select on ecossistema.nota_procuracoes to authenticated;
create policy "procuração: membros veem"
on ecossistema.nota_procuracoes for select to authenticated
using (ecossistema_privado.eh_membro(conta_id));
grant execute on function ecossistema.nota_procuradora() to authenticated;
grant execute on function ecossistema.nota_informar_procuracao(uuid) to authenticated;

-- Emissor: guarda o certificado da procuradora e atualiza a situação das procurações.
grant select, insert, update, delete on ecossistema_privado.nota_procuradora_cofre to locus_emissor;
create policy "emissor: tudo" on ecossistema_privado.nota_procuradora_cofre
  for all to locus_emissor using (true) with check (true);
grant select, insert, update on ecossistema.nota_procuracoes to locus_emissor;
create policy "emissor: tudo" on ecossistema.nota_procuracoes
  for all to locus_emissor using (true) with check (true);

grant all on ecossistema.nota_procuracoes to service_role;
grant execute on function ecossistema.nota_procuradora() to service_role;
