-- =============================================================================
-- Lócus Ponto · convite do funcionário por código
-- O gestor cadastra o funcionário e o app gera um código de 8 letras e números.
-- O gestor manda o código pelo WhatsApp; o funcionário cria o login dele e digita
-- o código. Isso liga o login ao cadastro, sem o gestor precisar saber senha de ninguém.
-- =============================================================================

alter table ecossistema.ponto_funcionarios
  add column convite_codigo text unique check (convite_codigo ~ '^[A-Z0-9]{8}$');

-- Gera o código: letras e números sem os parecidos (0/O, 1/I/L).
create or replace function ecossistema_privado.novo_codigo()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '')
  from generate_series(1, 8);
$$;

-- Funcionário cadastrado sem login ganha um código sozinho.
create or replace function ecossistema_privado.dar_codigo_convite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.usuario_id is null and new.convite_codigo is null then
    new.convite_codigo := ecossistema_privado.novo_codigo();
  end if;
  if new.usuario_id is not null then
    new.convite_codigo := null;
  end if;
  return new;
end;
$$;

create trigger ponto_funcionarios_codigo
before insert or update of usuario_id on ecossistema.ponto_funcionarios
for each row execute function ecossistema_privado.dar_codigo_convite();

-- Funcionários que já existiam sem login também ganham código.
update ecossistema.ponto_funcionarios
set convite_codigo = ecossistema_privado.novo_codigo()
where usuario_id is null and convite_codigo is null;

-- O funcionário logado digita o código e fica ligado ao cadastro. Devolve a conta.
create or replace function ecossistema.aceitar_convite(p_codigo text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_func ecossistema.ponto_funcionarios%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'É preciso estar logado.' using errcode = '42501';
  end if;
  select * into v_func from ecossistema.ponto_funcionarios
  where convite_codigo = upper(trim(p_codigo)) and usuario_id is null and ativo
  for update;
  if not found then
    raise exception 'Código não encontrado. Confira com o seu gerente.' using errcode = '22023';
  end if;
  update ecossistema.ponto_funcionarios set usuario_id = (select auth.uid()) where id = v_func.id;
  return v_func.conta_id;
end;
$$;

revoke execute on function ecossistema.aceitar_convite(text) from public, anon;
grant execute on function ecossistema.aceitar_convite(text) to authenticated;
grant execute on function ecossistema.aceitar_convite(text) to service_role;
grant execute on all functions in schema ecossistema_privado to anon, authenticated;
