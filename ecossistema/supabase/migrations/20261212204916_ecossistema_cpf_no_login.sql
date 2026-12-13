-- =============================================================================
-- Ecossistema · CPF no perfil, para entrar com CPF ou e-mail
--
-- - perfis.cpf: só números, único (um CPF = um acesso);
-- - o cadastro manda o CPF junto (raw_user_meta_data ->> 'cpf');
-- - quem já tem acesso coloca o CPF depois em "Conta" (definir_cpf);
-- - a troca CPF → e-mail acontece só na função ponto-entrar (chave de serviço),
--   então ninguém de fora consegue descobrir o e-mail de um CPF.
-- =============================================================================

-- ------------------------------------------------------- CPF é válido? -----
-- Mesma conta dos dígitos verificadores usada no app (formatos.js).
create or replace function ecossistema_privado.cpf_valido(p_cpf text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d int[];
  soma int;
  dv int;
begin
  if p_cpf is null or p_cpf !~ '^[0-9]{11}$' or p_cpf ~ '^(.)\1{10}$' then
    return false;
  end if;
  d := (select array_agg(substr(p_cpf, i, 1)::int order by i) from generate_series(1, 11) i);
  soma := 0;
  for i in 1..9 loop soma := soma + d[i] * (11 - i); end loop;
  dv := (soma * 10) % 11 % 10;
  if dv <> d[10] then return false; end if;
  soma := 0;
  for i in 1..10 loop soma := soma + d[i] * (12 - i); end loop;
  dv := (soma * 10) % 11 % 10;
  return dv = d[11];
end;
$$;

alter table ecossistema.perfis
  add column cpf text unique check (cpf is null or ecossistema_privado.cpf_valido(cpf));
comment on column ecossistema.perfis.cpf is 'CPF só com números. Permite entrar com CPF no lugar do e-mail.';

-- ------------------------------------------- novo login → perfil (com CPF) -----
-- Se o CPF vier inválido ou já for de outra pessoa, o acesso é criado sem CPF
-- (a pessoa coloca depois em "Conta"); o cadastro nunca falha por causa disso.
create or replace function ecossistema_privado.criar_perfil()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cpf text := regexp_replace(coalesce(new.raw_user_meta_data ->> 'cpf', ''), '[^0-9]', '', 'g');
begin
  if not ecossistema_privado.cpf_valido(v_cpf)
     or exists (select 1 from ecossistema.perfis where cpf = v_cpf) then
    v_cpf := null;
  end if;
  insert into ecossistema.perfis (id, email, nome, trocar_senha, cpf)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(left(new.raw_user_meta_data ->> 'nome', 120), ''),
    coalesce((new.raw_user_meta_data ->> 'trocar_senha')::boolean, false),
    v_cpf
  );
  return new;
end;
$$;

-- --------------------------------------------- colocar o CPF depois -----
create or replace function ecossistema.definir_cpf(p_cpf text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '[^0-9]', '', 'g');
begin
  if (select auth.uid()) is null then
    raise exception 'Faça login de novo.' using errcode = 'insufficient_privilege';
  end if;
  if not ecossistema_privado.cpf_valido(v_cpf) then
    raise exception 'CPF inválido.' using errcode = 'invalid_parameter_value';
  end if;
  if exists (select 1 from ecossistema.perfis where cpf = v_cpf and id <> (select auth.uid())) then
    raise exception 'Esse CPF já está em outro acesso.' using errcode = 'unique_violation';
  end if;
  update ecossistema.perfis set cpf = v_cpf where id = (select auth.uid());
end;
$$;

revoke all on function ecossistema.definir_cpf(text) from public, anon;
grant execute on function ecossistema.definir_cpf(text) to authenticated;
