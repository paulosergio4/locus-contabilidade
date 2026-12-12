-- =============================================================================
-- Ecossistema Lócus · base comum
-- Banco dos produtos vendidos para qualquer empresa (Lócus Ponto, Lócus Nota).
-- Fica no mesmo projeto Supabase do escritório, mas em esquemas próprios
-- ("ecossistema" e "ecossistema_privado"), sem tocar nas tabelas do escritório.
-- O login (auth) é o mesmo; os dados e as regras de acesso são separados.
-- Convenções (as mesmas do escritório):
--   * nomes em português, singular nas colunas e plural nas tabelas;
--   * dinheiro em centavos (bigint);
--   * funções com permissão de dono ficam no esquema "ecossistema_privado", com search_path = ''.
-- =============================================================================

create schema if not exists ecossistema;
create schema if not exists ecossistema_privado;
grant usage on schema ecossistema to anon, authenticated, service_role;

-- ---------------------------------------------------------------- tipos -----
-- Papel da pessoa dentro de uma conta (empresa assinante).
create type ecossistema.papel_conta as enum ('dono', 'gerente', 'funcionario');
create type ecossistema.produto as enum ('ponto', 'nota');
create type ecossistema.situacao_assinatura as enum ('teste', 'ativa', 'atrasada', 'cancelada');

-- -------------------------------------------------------------- perfis -----
-- Um perfil por login. Nasce sozinho quando alguém se cadastra (gatilho abaixo).
create table ecossistema.perfis (
  id uuid primary key references auth.users (id) on delete cascade,
  nome text not null default '' check (length(nome) <= 120),
  email text not null default '',
  telefone text check (length(telefone) <= 30),
  trocar_senha boolean not null default false,
  criado_em timestamptz not null default now()
);
comment on table ecossistema.perfis is 'Pessoas com login no Ecossistema: donos, gerentes e funcionários.';

-- -------------------------------------------------------------- contas -----
-- A empresa que assina um ou mais produtos. Não tem relação com os clientes do escritório.
create table ecossistema.contas (
  id uuid primary key default gen_random_uuid(),
  razao_social text not null check (length(razao_social) between 2 and 200),
  nome_fantasia text check (length(nome_fantasia) <= 200),
  -- CNPJ (14 dígitos) ou CPF (11 dígitos), só números.
  documento text not null unique check (documento ~ '^([0-9]{11}|[0-9]{14})$'),
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);
comment on table ecossistema.contas is 'Empresas que assinam produtos do Ecossistema Lócus.';

-- Quem acessa cada conta e com qual papel.
create table ecossistema.conta_membros (
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  usuario_id uuid not null references ecossistema.perfis (id) on delete cascade,
  papel ecossistema.papel_conta not null default 'funcionario',
  criado_em timestamptz not null default now(),
  primary key (conta_id, usuario_id)
);
create index conta_membros_usuario_idx on ecossistema.conta_membros (usuario_id);

-- --------------------------------------------------------- assinaturas -----
-- Um produto por linha. Só o servidor (cobrança no Asaas) muda a situação.
create table ecossistema.assinaturas (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references ecossistema.contas (id) on delete cascade,
  produto ecossistema.produto not null,
  plano text not null check (length(plano) between 1 and 40),
  situacao ecossistema.situacao_assinatura not null default 'teste',
  teste_ate date,
  valor_centavos bigint check (valor_centavos >= 0),
  criado_em timestamptz not null default now(),
  unique (conta_id, produto)
);
comment on table ecossistema.assinaturas is 'Produtos assinados por conta. Escrita só pelo servidor.';

-- ----------------------------------------------------------- permissões -----
-- A pessoa logada faz parte da conta?
create or replace function ecossistema_privado.eh_membro(p_conta uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from ecossistema.conta_membros
    where conta_id = p_conta and usuario_id = (select auth.uid())
  );
$$;

-- A pessoa logada é dona ou gerente da conta?
create or replace function ecossistema_privado.eh_gestor(p_conta uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from ecossistema.conta_membros
    where conta_id = p_conta and usuario_id = (select auth.uid()) and papel in ('dono', 'gerente')
  );
$$;

grant usage on schema ecossistema_privado to anon, authenticated;
grant execute on all functions in schema ecossistema_privado to anon, authenticated;

-- --------------------------------------------------- novo login → perfil -----
create or replace function ecossistema_privado.criar_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into ecossistema.perfis (id, email, nome, trocar_senha)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(left(new.raw_user_meta_data ->> 'nome', 120), ''),
    coalesce((new.raw_user_meta_data ->> 'trocar_senha')::boolean, false)
  );
  return new;
end;
$$;

create trigger ao_criar_usuario_ecossistema
after insert on auth.users
for each row execute function ecossistema_privado.criar_perfil();

-- Quem já tinha login antes desta migração (equipe e clientes do escritório) também ganha perfil.
insert into ecossistema.perfis (id, email, nome)
select id, coalesce(email, ''), coalesce(left(raw_user_meta_data ->> 'nome', 120), '')
from auth.users
on conflict (id) do nothing;

-- ------------------------------------------------- criar conta sozinho -----
-- Cadastro "self-service": quem está logado cria a empresa e vira dono dela.
-- Cada produto começa com 30 dias de teste.
create or replace function ecossistema.criar_conta(
  p_razao_social text,
  p_documento text,
  p_produtos ecossistema.produto[] default array['ponto']::ecossistema.produto[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_conta uuid;
  v_produto ecossistema.produto;
begin
  if (select auth.uid()) is null then
    raise exception 'É preciso estar logado para criar a conta.' using errcode = '42501';
  end if;

  insert into ecossistema.contas (razao_social, documento)
  values (trim(p_razao_social), regexp_replace(p_documento, '[^0-9]', '', 'g'))
  returning id into v_conta;

  insert into ecossistema.conta_membros (conta_id, usuario_id, papel)
  values (v_conta, (select auth.uid()), 'dono');

  foreach v_produto in array p_produtos loop
    insert into ecossistema.assinaturas (conta_id, produto, plano, situacao, teste_ate)
    values (v_conta, v_produto, 'inicial', 'teste', current_date + 30);
  end loop;

  return v_conta;
end;
$$;

revoke execute on function ecossistema.criar_conta(text, text, ecossistema.produto[]) from public, anon;
grant execute on function ecossistema.criar_conta(text, text, ecossistema.produto[]) to authenticated;
