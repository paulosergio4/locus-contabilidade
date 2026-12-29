-- =============================================================================
-- Ecossistema · Lócus Nota: o emissor (servidor que manda a nota ao governo)
-- Decisão do Paulo (12/12/2026): a nota de serviço sai direto pelo Sistema Nacional
-- da NFS-e (API pública e grátis), sem fornecedor. Quem envia é o emissor
-- (ecossistema/emissor/), que se conecta direto no banco com um usuário de servidor.
--
-- O que esta migração cria:
--   * cofre do certificado A1 de cada empresa (arquivo e senha cifrados pelo emissor;
--     a chave fica só no servidor, nunca no banco);
--   * numeração da DPS por CNPJ e série (o governo recusa número repetido);
--   * pendências de envio (quando a rede ou o governo falham, a nota assinada espera aqui);
--   * tributos da empresa no Simples (alíquota do ISS e percentual do Simples), que a Lócus confere;
--   * a hora do envio na nota (enviada_em), para conferir envios que ficaram sem resposta;
--   * bucket "notas" para o PDF e o XML, que o cliente baixa por link temporário.
-- Nada disso é visível para o app: só o servidor lê e escreve.
-- =============================================================================

create table ecossistema_privado.nota_certificados_cofre (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  cnpj text not null check (cnpj ~ '^[0-9]{14}$'),
  -- base64 de (iv 12 bytes | etiqueta 16 bytes | dados), AES-256-GCM.
  pfx_cifrado text not null,
  senha_cifrada text not null,
  atualizado_em timestamptz not null default now()
);
comment on table ecossistema_privado.nota_certificados_cofre is
  'Certificado A1 de cada empresa, cifrado pelo emissor. A chave fica só no servidor.';

create table ecossistema_privado.nota_dps_numero (
  cnpj text not null check (cnpj ~ '^[0-9]{14}$'),
  serie text not null check (serie ~ '^[0-9]{1,5}$'),
  ultimo bigint not null default 0 check (ultimo >= 0),
  primary key (cnpj, serie)
);

-- Próximo número da DPS. Atômico: duas emissões ao mesmo tempo nunca pegam o mesmo número.
create or replace function ecossistema_privado.nota_proximo_dps(p_cnpj text, p_serie text)
returns bigint
language sql
set search_path = ''
as $$
  insert into ecossistema_privado.nota_dps_numero as n (cnpj, serie, ultimo)
  values (p_cnpj, p_serie, 1)
  on conflict (cnpj, serie) do update set ultimo = n.ultimo + 1
  returning ultimo;
$$;

create table ecossistema_privado.nota_pendentes (
  id text primary key,
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  -- Entrada do RetryStore da biblioteca open-nfse (XML assinado, tentativas, próximo horário).
  conteudo jsonb not null,
  criado_em timestamptz not null default now()
);
create index nota_pendentes_conta_idx on ecossistema_privado.nota_pendentes (conta_id);
comment on table ecossistema_privado.nota_pendentes is
  'Envios que falharam por rede ou instabilidade do governo. O emissor tenta de novo.';

-- Tributos de quem está no Simples (ME/EPP). O MEI não precisa: a nota sai sem alíquota.
-- Quem preenche é a Lócus (SQL ou, no futuro, a área da equipe), depois de conferir.
create table ecossistema_privado.nota_empresa_tributos (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  aliquota_iss numeric(5, 2) check (aliquota_iss between 2 and 5),
  percentual_simples numeric(5, 2) check (percentual_simples between 0 and 33),
  conferido_por text,
  atualizado_em timestamptz not null default now()
);
comment on table ecossistema_privado.nota_empresa_tributos is
  'Alíquota do ISS e percentual do Simples de cada empresa (ME/EPP), conferidos pela Lócus.';

-- Hora em que o emissor pegou ou enviou a nota. Junto com provedor_ref (número da DPS),
-- permite saber se uma nota ficou sem resposta e perguntar ao governo o que houve.
alter table ecossistema.nota_emitidas add column enviada_em timestamptz;
create index nota_emitidas_fila_idx on ecossistema.nota_emitidas (pedida_em)
  where situacao in ('na_fila', 'cancelando');

-- Ninguém do app chega nessas tabelas. O esquema privado é usável pelo app só para as
-- funções de checagem; por isso a trava fica explícita em cada objeto novo.
alter table ecossistema_privado.nota_certificados_cofre enable row level security;
alter table ecossistema_privado.nota_dps_numero enable row level security;
alter table ecossistema_privado.nota_pendentes enable row level security;
alter table ecossistema_privado.nota_empresa_tributos enable row level security;
revoke all on ecossistema_privado.nota_certificados_cofre,
  ecossistema_privado.nota_dps_numero, ecossistema_privado.nota_pendentes,
  ecossistema_privado.nota_empresa_tributos
  from public, anon, authenticated;
revoke all on function ecossistema_privado.nota_proximo_dps(text, text) from public, anon, authenticated;

-- Usuário do emissor: entra só com senha própria (criada à mão no painel, nunca aqui)
-- e só mexe no que precisa. Sem login até alguém definir a senha.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'locus_emissor') then
    create role locus_emissor nologin;
  end if;
end;
$$;
grant usage on schema ecossistema, ecossistema_privado to locus_emissor;
grant select on ecossistema.nota_empresas, ecossistema.contas to locus_emissor;
-- O app não pode escrever enviada_em (só as colunas do pedido, ver a migração do Nota).
grant select, update on ecossistema.nota_emitidas to locus_emissor;
grant select, insert, update on ecossistema.nota_certificados to locus_emissor;
grant select, insert, update, delete on ecossistema_privado.nota_certificados_cofre,
  ecossistema_privado.nota_dps_numero, ecossistema_privado.nota_pendentes to locus_emissor;
grant select on ecossistema_privado.nota_empresa_tributos to locus_emissor;
grant execute on function ecossistema_privado.nota_proximo_dps(text, text) to locus_emissor;
create policy "emissor: tudo" on ecossistema_privado.nota_certificados_cofre
  for all to locus_emissor using (true) with check (true);
create policy "emissor: tudo" on ecossistema_privado.nota_dps_numero
  for all to locus_emissor using (true) with check (true);
create policy "emissor: tudo" on ecossistema_privado.nota_pendentes
  for all to locus_emissor using (true) with check (true);
create policy "emissor: ler" on ecossistema_privado.nota_empresa_tributos
  for select to locus_emissor using (true);
create policy "emissor: ler" on ecossistema.nota_emitidas
  for select to locus_emissor using (true);
create policy "emissor: gravar resultado" on ecossistema.nota_emitidas
  for update to locus_emissor using (true) with check (true);
create policy "emissor: ler" on ecossistema.nota_empresas
  for select to locus_emissor using (true);
create policy "emissor: ler" on ecossistema.contas
  for select to locus_emissor using (true);
create policy "emissor: certificado" on ecossistema.nota_certificados
  for all to locus_emissor using (true) with check (true);

-- PDF e XML das notas: bucket privado, caminho <conta>/<nota>.pdf|.xml.
-- Quem é da empresa baixa por link temporário; só o servidor grava.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notas', 'notas', false, 5242880, array['application/pdf', 'application/xml', 'text/xml'])
on conflict (id) do nothing;

create policy "notas: ver as da própria empresa"
on storage.objects for select to authenticated
using (
  bucket_id = 'notas'
  and ecossistema_privado.eh_membro(
    case when split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(name, '/', 1)::uuid end
  )
);
