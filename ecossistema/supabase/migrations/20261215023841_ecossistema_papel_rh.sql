-- Papel "RH" na conta (pedido do Paulo em 15/12/2026).
--
-- O RH cuida da equipe e do ponto com os mesmos poderes do gerente: painel do dia, equipe e
-- escalas, aprovar ajustes, espelho do mês, banco de horas e planilha para a folha.
-- Só o dono não pode ser tirado da conta (como já é hoje).
--
-- O valor novo do enum só pode ser usado depois que esta migração terminar; por isso a função
-- compara o papel como texto.

alter type ecossistema.papel_conta add value if not exists 'rh' after 'gerente';

-- A pessoa logada é dona, gerente ou RH da conta?
create or replace function ecossistema_privado.eh_gestor(p_conta uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from ecossistema.conta_membros
    where conta_id = p_conta and usuario_id = (select auth.uid())
      and papel::text in ('dono', 'gerente', 'rh')
  );
$$;
