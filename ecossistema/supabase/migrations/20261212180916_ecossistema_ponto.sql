-- =============================================================================
-- Lócus Ponto · tabelas e funções
-- Segue a Portaria MTP 671/2021 (REP-P):
--   * cada batida ganha um número sequencial por empresa (NSR) e um código de
--     segurança (hash SHA-256) encadeado com a batida anterior;
--   * a batida original nunca é alterada nem apagada. Correções viram um
--     "ajuste" separado, aprovado pelo gerente, e as duas coisas ficam guardadas;
--   * o sistema não bloqueia batida por horário nem por local: fora da área só
--     fica marcado, para o gerente ver.
-- =============================================================================

create type ecossistema.origem_marcacao as enum ('celular', 'aparelho_fixo');
create type ecossistema.tipo_escala as enum ('semanal', '12x36');
create type ecossistema.tipo_ajuste as enum ('incluir', 'desconsiderar');
create type ecossistema.situacao_ajuste as enum ('pendente', 'aprovado', 'recusado');

-- -------------------------------------------------------- configuração -----
-- Como a empresa quer que o ponto seja batido. Uma linha por conta.
create table ecossistema.ponto_configuracoes (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  permite_celular boolean not null default true,
  exige_foto boolean not null default false,
  permite_aparelho_fixo boolean not null default false,
  -- Local da empresa e raio aceito. Sem local, a distância não é calculada.
  latitude double precision check (latitude between -90 and 90),
  longitude double precision check (longitude between -180 and 180),
  raio_metros integer not null default 200 check (raio_metros between 20 and 5000),
  atualizado_em timestamptz not null default now()
);
comment on column ecossistema.ponto_configuracoes.exige_foto is 'Foto do rosto é dado sensível (LGPD): só com consentimento do funcionário.';

-- ------------------------------------------------------------- escalas -----
create table ecossistema.ponto_escalas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  nome text not null check (length(nome) between 1 and 80),
  tipo ecossistema.tipo_escala not null default 'semanal',
  entrada time not null,
  saida time not null,
  intervalo_minutos integer not null default 60 check (intervalo_minutos between 0 and 360),
  -- Semanal: dias de trabalho (0 = domingo ... 6 = sábado).
  dias_semana smallint[] not null default '{1,2,3,4,5}' check (dias_semana <@ '{0,1,2,3,4,5,6}'),
  -- 12x36: um dia em que a pessoa trabalhou, para calcular os seguintes.
  inicio_ciclo date,
  criado_em timestamptz not null default now(),
  check (tipo <> '12x36' or inicio_ciclo is not null)
);
create index ponto_escalas_conta_idx on ecossistema.ponto_escalas (conta_id);

-- -------------------------------------------------------- funcionários -----
create table ecossistema.ponto_funcionarios (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  -- Login do funcionário no app (vazio até ele ser convidado).
  usuario_id uuid references ecossistema.perfis (id) on delete set null,
  nome text not null check (length(nome) between 2 and 120),
  cpf text not null check (cpf ~ '^[0-9]{11}$'),
  escala_id uuid references ecossistema.ponto_escalas (id) on delete set null,
  admissao date,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  unique (conta_id, cpf),
  unique (conta_id, usuario_id)
);
create index ponto_funcionarios_usuario_idx on ecossistema.ponto_funcionarios (usuario_id);

-- ----------------------------------------------------------- marcações -----
-- Contador de NSR por conta. Ninguém lê nem escreve direto: só a função bater_ponto.
create table ecossistema.ponto_contadores (
  conta_id uuid primary key references ecossistema.contas (id) on delete cascade,
  ultimo_nsr bigint not null default 0,
  ultimo_hash text not null default ''
);

create table ecossistema.ponto_marcacoes (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete restrict,
  funcionario_id uuid not null references ecossistema.ponto_funcionarios (id) on delete restrict,
  nsr bigint not null check (nsr > 0),
  -- Hora do servidor, nunca a do aparelho.
  marcado_em timestamptz not null default now(),
  origem ecossistema.origem_marcacao not null,
  latitude double precision,
  longitude double precision,
  precisao_metros real,
  distancia_metros integer,
  fora_da_area boolean not null default false,
  foto_caminho text,
  hash_anterior text not null,
  hash text not null,
  registrado_por uuid references ecossistema.perfis (id) on delete set null,
  unique (conta_id, nsr)
);
comment on table ecossistema.ponto_marcacoes is 'Batidas originais (REP-P). Só inserção pela função bater_ponto; nunca alteradas.';
create index ponto_marcacoes_funcionario_idx on ecossistema.ponto_marcacoes (funcionario_id, marcado_em desc);
create index ponto_marcacoes_conta_dia_idx on ecossistema.ponto_marcacoes (conta_id, marcado_em desc);

-- Trava contra alteração e exclusão, valendo até para o dono do banco.
create or replace function ecossistema_privado.marcacao_imutavel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Batida de ponto não pode ser alterada nem apagada. Use um ajuste.'
    using errcode = '42501';
end;
$$;

create trigger ponto_marcacoes_imutavel
before update or delete on ecossistema.ponto_marcacoes
for each row execute function ecossistema_privado.marcacao_imutavel();

-- ------------------------------------------------------------- ajustes -----
-- "Esqueci de bater" (incluir) ou "essa batida está errada" (desconsiderar).
create table ecossistema.ponto_ajustes (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete restrict,
  funcionario_id uuid not null references ecossistema.ponto_funcionarios (id) on delete restrict,
  tipo ecossistema.tipo_ajuste not null,
  -- incluir: o horário que deveria ter sido batido.
  horario timestamptz,
  -- desconsiderar: a batida original em questão (que continua guardada).
  marcacao_id uuid references ecossistema.ponto_marcacoes (id) on delete restrict,
  motivo text not null check (length(motivo) between 3 and 500),
  situacao ecossistema.situacao_ajuste not null default 'pendente',
  pedido_por uuid default auth.uid() references ecossistema.perfis (id) on delete set null,
  decidido_por uuid references ecossistema.perfis (id) on delete set null,
  decidido_em timestamptz,
  criado_em timestamptz not null default now(),
  check ((tipo = 'incluir' and horario is not null) or (tipo = 'desconsiderar' and marcacao_id is not null))
);
create index ponto_ajustes_conta_idx on ecossistema.ponto_ajustes (conta_id, situacao);

-- --------------------------------------------- funcionário com login -----
-- Funcionário ligado a um login entra na conta com papel "funcionario".
create or replace function ecossistema_privado.ligar_funcionario_a_conta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.usuario_id is not null then
    insert into ecossistema.conta_membros (conta_id, usuario_id, papel)
    values (new.conta_id, new.usuario_id, 'funcionario')
    on conflict (conta_id, usuario_id) do nothing;
  end if;
  return new;
end;
$$;

create trigger ponto_funcionarios_ligar
after insert or update of usuario_id on ecossistema.ponto_funcionarios
for each row execute function ecossistema_privado.ligar_funcionario_a_conta();

-- ---------------------------------------------------------- distância -----
-- Distância em metros entre dois pontos (fórmula de haversine).
create or replace function ecossistema_privado.distancia_metros(
  p_lat1 double precision, p_lon1 double precision,
  p_lat2 double precision, p_lon2 double precision
)
returns integer
language sql
immutable
set search_path = ''
as $$
  select round(
    2 * 6371000 * asin(sqrt(
      power(sin(radians(p_lat2 - p_lat1) / 2), 2)
      + cos(radians(p_lat1)) * cos(radians(p_lat2)) * power(sin(radians(p_lon2 - p_lon1) / 2), 2)
    ))
  )::integer;
$$;

-- -------------------------------------------------------- bater ponto -----
-- Única porta de entrada das batidas. Pega o funcionário pelo login, numera (NSR),
-- calcula o hash encadeado e devolve o que vai no comprovante.
create or replace function ecossistema.bater_ponto(
  p_conta uuid,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_precisao_metros real default null,
  p_foto_caminho text default null
)
returns ecossistema.ponto_marcacoes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_func ecossistema.ponto_funcionarios%rowtype;
  v_conf ecossistema.ponto_configuracoes%rowtype;
  v_cont ecossistema.ponto_contadores%rowtype;
  v_agora timestamptz := now();
  v_distancia integer;
  v_hash text;
  v_marcacao ecossistema.ponto_marcacoes%rowtype;
begin
  select * into v_func from ecossistema.ponto_funcionarios
  where conta_id = p_conta and usuario_id = (select auth.uid()) and ativo;
  if not found then
    raise exception 'Você não está cadastrado como funcionário desta empresa.' using errcode = '42501';
  end if;

  select * into v_conf from ecossistema.ponto_configuracoes where conta_id = p_conta;
  if found and not v_conf.permite_celular then
    raise exception 'Esta empresa não usa ponto pelo celular.' using errcode = '42501';
  end if;
  if found and v_conf.exige_foto and p_foto_caminho is null then
    raise exception 'Esta empresa pede foto ao bater o ponto.' using errcode = '22023';
  end if;

  if v_conf.latitude is not null and p_latitude is not null and p_longitude is not null then
    v_distancia := ecossistema_privado.distancia_metros(v_conf.latitude, v_conf.longitude, p_latitude, p_longitude);
  end if;

  -- Trava o contador da conta: duas batidas ao mesmo tempo nunca pegam o mesmo NSR.
  insert into ecossistema.ponto_contadores (conta_id) values (p_conta) on conflict (conta_id) do nothing;
  select * into v_cont from ecossistema.ponto_contadores where conta_id = p_conta for update;

  v_hash := encode(sha256(convert_to(concat_ws('|',
    v_cont.ultimo_hash, v_cont.ultimo_nsr + 1, v_func.cpf,
    to_char(v_agora at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  ), 'UTF8')), 'hex');

  insert into ecossistema.ponto_marcacoes (
    conta_id, funcionario_id, nsr, marcado_em, origem, latitude, longitude, precisao_metros,
    distancia_metros, fora_da_area, foto_caminho, hash_anterior, hash, registrado_por
  ) values (
    p_conta, v_func.id, v_cont.ultimo_nsr + 1, v_agora, 'celular', p_latitude, p_longitude, p_precisao_metros,
    v_distancia, coalesce(v_distancia > v_conf.raio_metros, false), p_foto_caminho,
    v_cont.ultimo_hash, v_hash, (select auth.uid())
  ) returning * into v_marcacao;

  update ecossistema.ponto_contadores set ultimo_nsr = v_marcacao.nsr, ultimo_hash = v_hash
  where conta_id = p_conta;

  return v_marcacao;
end;
$$;

-- ----------------------------------------------------- decidir ajuste -----
create or replace function ecossistema.decidir_ajuste(p_ajuste uuid, p_aprovar boolean)
returns ecossistema.ponto_ajustes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ajuste ecossistema.ponto_ajustes%rowtype;
begin
  select * into v_ajuste from ecossistema.ponto_ajustes where id = p_ajuste for update;
  if not found or not ecossistema_privado.eh_gestor(v_ajuste.conta_id) then
    raise exception 'Só o dono ou o gerente decide ajustes.' using errcode = '42501';
  end if;
  if v_ajuste.situacao <> 'pendente' then
    raise exception 'Este ajuste já foi decidido.' using errcode = '22023';
  end if;

  update ecossistema.ponto_ajustes
  set situacao = case when p_aprovar then 'aprovado'::ecossistema.situacao_ajuste else 'recusado' end,
      decidido_por = (select auth.uid()),
      decidido_em = now()
  where id = p_ajuste
  returning * into v_ajuste;
  return v_ajuste;
end;
$$;

revoke execute on function ecossistema.bater_ponto(uuid, double precision, double precision, real, text) from public, anon;
revoke execute on function ecossistema.decidir_ajuste(uuid, boolean) from public, anon;
grant execute on function ecossistema.bater_ponto(uuid, double precision, double precision, real, text) to authenticated;
grant execute on function ecossistema.decidir_ajuste(uuid, boolean) to authenticated;
grant execute on all functions in schema ecossistema_privado to anon, authenticated;
