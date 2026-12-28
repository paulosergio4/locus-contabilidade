-- Mudar o cargo do funcionário no app (pedido do Paulo em 15/12/2026).
--
-- Em Equipe, o gestor (dono, gerente ou RH) toca no funcionário e escolhe o cargo:
-- funcionário, gerente ou RH. Regras:
-- - só vale para quem já criou o acesso (o cargo fica no login, em conta_membros);
-- - ninguém muda o cargo do dono nem o próprio cargo;
-- - ninguém vira dono por aqui.
-- A tabela conta_membros continua sem permissão de update direto; a mudança passa só por esta função.

create or replace function ecossistema.mudar_cargo(p_funcionario uuid, p_papel text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_func ecossistema.ponto_funcionarios%rowtype;
  v_atual text;
begin
  if (select auth.uid()) is null then
    raise exception 'É preciso estar logado.' using errcode = '42501';
  end if;
  if p_papel not in ('funcionario', 'gerente', 'rh') then
    raise exception 'Cargo inválido.' using errcode = '22023';
  end if;
  select * into v_func from ecossistema.ponto_funcionarios where id = p_funcionario;
  if not found or not ecossistema_privado.eh_gestor(v_func.conta_id) then
    raise exception 'Só o dono, o gerente ou o RH muda o cargo.' using errcode = '42501';
  end if;
  if v_func.usuario_id is null then
    raise exception 'Essa pessoa ainda não criou o acesso. Mande o código de convite primeiro.'
      using errcode = '22023';
  end if;
  if v_func.usuario_id = (select auth.uid()) then
    raise exception 'Você não pode mudar o próprio cargo.' using errcode = '42501';
  end if;
  select papel::text into v_atual from ecossistema.conta_membros
  where conta_id = v_func.conta_id and usuario_id = v_func.usuario_id
  for update;
  if v_atual = 'dono' then
    raise exception 'O cargo do dono não muda.' using errcode = '42501';
  end if;
  insert into ecossistema.conta_membros (conta_id, usuario_id, papel)
  values (v_func.conta_id, v_func.usuario_id, p_papel::ecossistema.papel_conta)
  on conflict (conta_id, usuario_id) do update set papel = excluded.papel;
end;
$$;

revoke all on function ecossistema.mudar_cargo(uuid, text) from public;
grant execute on function ecossistema.mudar_cargo(uuid, text) to authenticated;
