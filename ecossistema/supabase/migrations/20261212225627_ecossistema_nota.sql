-- =============================================================================
-- Ecossistema Lócus · Lócus Nota
-- Notas de serviço (NFS-e nacional) e de produto (NF-e) e guias (DAS do MEI e do
-- Simples) para quem emite sozinho, sem contador.
--
-- Como a emissão funciona:
--   1. o app grava o pedido em nota_emitidas (situação "na_fila");
--      o gatilho nota_preparar confere a assinatura, soma o valor e marca nota extra;
--   2. uma função no servidor (com a chave de serviço) manda o pedido para a API de
--      notas (fornecedor ainda a escolher) e grava o resultado: número, PDF, XML ou o
--      motivo da recusa. O app nunca muda a situação de uma nota.
--   3. cancelar é um pedido (nota_pedir_cancelamento); quem cancela de fato é o servidor.
-- Guias (nota_guias) e certificado (nota_certificados) também só o servidor grava.
-- Convenções iguais às da base: dinheiro em centavos, funções com search_path = ''.
-- =============================================================================

-- ---------------------------------------------------------------- tipos -----
create type ecossistema.nota_regime as enum ('mei', 'simples', 'outro');
create type ecossistema.nota_tipo as enum ('servico', 'produto');
create type ecossistema.nota_situacao as enum ('na_fila', 'autorizada', 'recusada', 'cancelando', 'cancelada');
create type ecossistema.nota_guia_tipo as enum ('das_mei', 'das_simples');
create type ecossistema.nota_guia_situacao as enum ('aberta', 'paga', 'vencida');

-- ------------------------------------------------------ dados da empresa -----
-- O que a nota precisa saber da empresa. Quase tudo vem da Receita pelo CNPJ, no cadastro.
create table ecossistema.nota_empresas (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  regime ecossistema.nota_regime not null default 'mei',
  cnae text check (cnae ~ '^[0-9]{7}$'),
  atividade text check (length(atividade) <= 300),
  inscricao_municipal text check (length(inscricao_municipal) <= 20),
  inscricao_estadual text check (length(inscricao_estadual) <= 20),
  cep text check (cep ~ '^[0-9]{8}$'),
  logradouro text check (length(logradouro) <= 200),
  numero text check (length(numero) <= 20),
  complemento text check (length(complemento) <= 100),
  bairro text check (length(bairro) <= 100),
  municipio text check (length(municipio) <= 100),
  municipio_ibge text check (municipio_ibge ~ '^[0-9]{7}$'),
  uf text check (uf ~ '^[A-Z]{2}$'),
  email text check (length(email) <= 200),
  telefone text check (length(telefone) <= 30),
  -- Serviço mais comum, para a nota já vir pronta. Código = item da lista da LC 116 (ex.: 06.01).
  servico_codigo text check (servico_codigo ~ '^[0-9]{2}\.[0-9]{2}$'),
  servico_descricao text check (length(servico_descricao) <= 300),
  vende_produto boolean not null default false,
  atualizado_em timestamptz not null default now()
);
comment on table ecossistema.nota_empresas is 'Dados fiscais da empresa usados nas notas (Lócus Nota).';

-- -------------------------------------------------------------- clientes -----
-- Quem recebe a nota (tomador ou destinatário). Documento é opcional para serviço.
create table ecossistema.nota_clientes (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  documento text check (documento ~ '^([0-9]{11}|[0-9]{14})$'),
  nome text not null check (length(nome) between 2 and 200),
  email text check (length(email) <= 200),
  telefone text check (length(telefone) <= 30),
  cep text check (cep ~ '^[0-9]{8}$'),
  logradouro text check (length(logradouro) <= 200),
  numero text check (length(numero) <= 20),
  bairro text check (length(bairro) <= 100),
  municipio text check (length(municipio) <= 100),
  municipio_ibge text check (municipio_ibge ~ '^[0-9]{7}$'),
  uf text check (uf ~ '^[A-Z]{2}$'),
  criado_em timestamptz not null default now(),
  unique (conta_id, documento)
);
create index nota_clientes_conta_idx on ecossistema.nota_clientes (conta_id, nome);

-- ------------------------------------------------- serviços e produtos -----
create table ecossistema.nota_itens (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  tipo ecossistema.nota_tipo not null default 'servico',
  descricao text not null check (length(descricao) between 2 and 300),
  valor_centavos bigint check (valor_centavos > 0),
  servico_codigo text check (servico_codigo ~ '^[0-9]{2}\.[0-9]{2}$'),
  ncm text check (ncm ~ '^[0-9]{8}$'),
  unidade text not null default 'UN' check (length(unidade) between 1 and 6),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
create index nota_itens_conta_idx on ecossistema.nota_itens (conta_id, tipo);

-- --------------------------------------------------- certificado digital -----
-- Só os dados de exibição. O arquivo .pfx e a senha ficam com o emissor (servidor), nunca aqui.
create table ecossistema.nota_certificados (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  titular text not null,
  valido_ate date not null,
  enviado_em timestamptz not null default now()
);

-- ------------------------------------------------------------- notas -----
create table ecossistema.nota_emitidas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  tipo ecossistema.nota_tipo not null default 'servico',
  cliente_id uuid references ecossistema.nota_clientes (id) on delete set null,
  -- Cópia do cliente no momento da emissão (a nota não muda se o cadastro mudar).
  tomador jsonb not null default '{}'::jsonb check (jsonb_typeof(tomador) = 'object'),
  -- [{ descricao, quantidade, valor_unitario_centavos, servico_codigo?, ncm?, unidade? }]
  itens jsonb not null check (jsonb_typeof(itens) = 'array' and jsonb_array_length(itens) between 1 and 50),
  descricao text check (length(descricao) <= 2000),
  valor_centavos bigint not null default 0 check (valor_centavos >= 0),
  competencia date not null default current_date,
  situacao ecossistema.nota_situacao not null default 'na_fila',
  extra boolean not null default false,
  refeita_de uuid references ecossistema.nota_emitidas (id) on delete set null,
  -- Preenchidos só pelo servidor, com a resposta da prefeitura ou da Sefaz.
  numero text,
  chave text,
  link_pdf text,
  link_xml text,
  motivo_recusa text,
  motivo_cancelamento text,
  provedor_ref text,
  pedida_em timestamptz not null default now(),
  autorizada_em timestamptz,
  criado_por uuid references ecossistema.perfis (id) on delete set null
);
create index nota_emitidas_conta_idx on ecossistema.nota_emitidas (conta_id, pedida_em desc);
comment on table ecossistema.nota_emitidas is
  'Notas pedidas e emitidas. O app só insere; a situação muda pelo servidor.';

-- ------------------------------------------------------------- guias -----
create table ecossistema.nota_guias (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  tipo ecossistema.nota_guia_tipo not null,
  competencia date not null check (extract(day from competencia) = 1),
  valor_centavos bigint not null check (valor_centavos >= 0),
  vencimento date not null,
  codigo_barras text,
  pix_copia_cola text,
  link_pdf text,
  situacao ecossistema.nota_guia_situacao not null default 'aberta',
  criado_em timestamptz not null default now(),
  unique (conta_id, tipo, competencia)
);

-- ------------------------------------------------------------ regras -----
-- Notas por mês em cada plano. Acima disso a nota sai normalmente e é cobrada como extra.
create or replace function ecossistema_privado.nota_limite(p_plano text)
returns int
language sql
immutable
set search_path = ''
as $$
  select case when p_plano = 'empresa' then 50 else 15 end;
$$;

-- Prepara o pedido de nota antes de gravar: confere assinatura e plano, soma os itens,
-- marca nota extra e não deixa o app escolher situação, número ou links.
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
  if v_assinatura.id is null
     or v_assinatura.situacao not in ('teste', 'ativa')
     or (v_assinatura.situacao = 'teste' and v_assinatura.teste_ate < current_date) then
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

create trigger nota_preparar
before insert on ecossistema.nota_emitidas
for each row execute function ecossistema_privado.nota_preparar();

-- ----------------------------------------------- começar a usar o Nota -----
-- Liga o Lócus Nota numa empresa (nova ou que já usa o Ponto): 30 dias grátis, plano
-- escolhido pelo regime (MEI → "mei"; os outros → "empresa"). Durante o teste, rodar de
-- novo só troca o plano. Só dono ou gerente.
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
  values (p_conta, 'nota', v_plano, 'teste', current_date + 30)
  on conflict (conta_id, produto) do update
    set plano = excluded.plano
    where ecossistema.assinaturas.situacao = 'teste';
end;
$$;

revoke all on function ecossistema.nota_comecar(uuid, ecossistema.nota_regime) from public, anon;
grant execute on function ecossistema.nota_comecar(uuid, ecossistema.nota_regime) to authenticated;

-- ------------------------------------------------------ pedir cancelamento -----
-- A Sefaz pede justificativa de pelo menos 15 letras; usamos a mesma regra nas duas notas.
create or replace function ecossistema.nota_pedir_cancelamento(p_nota uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nota ecossistema.nota_emitidas;
begin
  select * into v_nota from ecossistema.nota_emitidas where id = p_nota;
  if v_nota.id is null or not ecossistema_privado.eh_gestor(v_nota.conta_id) then
    raise exception 'Só o dono ou o gerente pode cancelar notas.' using errcode = 'insufficient_privilege';
  end if;
  if v_nota.situacao <> 'autorizada' then
    raise exception 'Só dá para cancelar uma nota já emitida.' using errcode = 'check_violation';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 15 then
    raise exception 'Explique o motivo com pelo menos 15 letras.' using errcode = 'check_violation';
  end if;
  update ecossistema.nota_emitidas
  set situacao = 'cancelando', motivo_cancelamento = left(trim(p_motivo), 255)
  where id = p_nota;
end;
$$;

revoke all on function ecossistema.nota_pedir_cancelamento(uuid, text) from public, anon;
grant execute on function ecossistema.nota_pedir_cancelamento(uuid, text) to authenticated;

-- ------------------------------------------------ regras de acesso (RLS) -----
alter table ecossistema.nota_empresas enable row level security;
alter table ecossistema.nota_clientes enable row level security;
alter table ecossistema.nota_itens enable row level security;
alter table ecossistema.nota_certificados enable row level security;
alter table ecossistema.nota_emitidas enable row level security;
alter table ecossistema.nota_guias enable row level security;

revoke all on ecossistema.nota_empresas, ecossistema.nota_clientes, ecossistema.nota_itens,
  ecossistema.nota_certificados, ecossistema.nota_emitidas, ecossistema.nota_guias from anon, authenticated;

-- Dados da empresa: membros veem; dono ou gerente cria e edita.
grant select, insert, update on ecossistema.nota_empresas to authenticated;

create policy "nota empresa: membros veem"
on ecossistema.nota_empresas for select to authenticated
using (ecossistema_privado.eh_membro(conta_id));

create policy "nota empresa: gestor cria"
on ecossistema.nota_empresas for insert to authenticated
with check (ecossistema_privado.eh_gestor(conta_id));

create policy "nota empresa: gestor edita"
on ecossistema.nota_empresas for update to authenticated
using (ecossistema_privado.eh_gestor(conta_id))
with check (ecossistema_privado.eh_gestor(conta_id));

-- Clientes e itens: quem emite nota (qualquer membro) também cadastra.
grant select, insert, update, delete on ecossistema.nota_clientes to authenticated;

create policy "nota clientes: membros veem"
on ecossistema.nota_clientes for select to authenticated
using (ecossistema_privado.eh_membro(conta_id));

create policy "nota clientes: membros cadastram"
on ecossistema.nota_clientes for insert to authenticated
with check (ecossistema_privado.eh_membro(conta_id));

create policy "nota clientes: membros editam"
on ecossistema.nota_clientes for update to authenticated
using (ecossistema_privado.eh_membro(conta_id))
with check (ecossistema_privado.eh_membro(conta_id));

create policy "nota clientes: gestor apaga"
on ecossistema.nota_clientes for delete to authenticated
using (ecossistema_privado.eh_gestor(conta_id));

grant select, insert, update, delete on ecossistema.nota_itens to authenticated;

create policy "nota itens: membros veem"
on ecossistema.nota_itens for select to authenticated
using (ecossistema_privado.eh_membro(conta_id));

create policy "nota itens: membros cadastram"
on ecossistema.nota_itens for insert to authenticated
with check (ecossistema_privado.eh_membro(conta_id));

create policy "nota itens: membros editam"
on ecossistema.nota_itens for update to authenticated
using (ecossistema_privado.eh_membro(conta_id))
with check (ecossistema_privado.eh_membro(conta_id));

create policy "nota itens: gestor apaga"
on ecossistema.nota_itens for delete to authenticated
using (ecossistema_privado.eh_gestor(conta_id));

-- Certificado e guias: só leitura (o servidor grava).
grant select on ecossistema.nota_certificados, ecossistema.nota_guias to authenticated;

create policy "nota certificado: membros veem"
on ecossistema.nota_certificados for select to authenticated
using (ecossistema_privado.eh_membro(conta_id));

create policy "nota guias: membros veem"
on ecossistema.nota_guias for select to authenticated
using (ecossistema_privado.eh_membro(conta_id));

-- Notas: membros veem e pedem. Só as colunas do pedido podem ser enviadas pelo app;
-- nada pode ser alterado nem apagado (nota emitida só se cancela, pelo servidor).
grant select on ecossistema.nota_emitidas to authenticated;
grant insert (conta_id, tipo, cliente_id, tomador, itens, descricao, competencia, refeita_de)
  on ecossistema.nota_emitidas to authenticated;

create policy "notas: membros veem"
on ecossistema.nota_emitidas for select to authenticated
using (ecossistema_privado.eh_membro(conta_id));

create policy "notas: membros pedem"
on ecossistema.nota_emitidas for insert to authenticated
with check (ecossistema_privado.eh_membro(conta_id));

-- Servidor (emissor de notas, Serpro, cobrança) escreve em tudo.
grant all on ecossistema.nota_empresas, ecossistema.nota_clientes, ecossistema.nota_itens,
  ecossistema.nota_certificados, ecossistema.nota_emitidas, ecossistema.nota_guias to service_role;
grant execute on function ecossistema.nota_comecar(uuid, ecossistema.nota_regime) to service_role;
grant execute on function ecossistema.nota_pedir_cancelamento(uuid, text) to service_role;
