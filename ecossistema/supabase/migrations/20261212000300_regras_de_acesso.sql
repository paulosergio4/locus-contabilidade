-- =============================================================================
-- Ecossistema Lócus · regras de acesso (Row Level Security)
-- Princípio: cada pessoa só vê as contas de que faz parte. Dentro da conta,
-- dono e gerente veem tudo; o funcionário vê só o próprio ponto.
-- Começa sem nada liberado (revoke) e libera só o necessário (grant + policy).
-- Chamadas como (select privado.eh_gestor(...)) ficam entre parênteses para o
-- Postgres calcular uma vez por consulta quando possível.
-- =============================================================================

alter table public.perfis enable row level security;
alter table public.contas enable row level security;
alter table public.conta_membros enable row level security;
alter table public.assinaturas enable row level security;
alter table public.ponto_configuracoes enable row level security;
alter table public.ponto_escalas enable row level security;
alter table public.ponto_funcionarios enable row level security;
alter table public.ponto_contadores enable row level security;
alter table public.ponto_marcacoes enable row level security;
alter table public.ponto_ajustes enable row level security;

revoke all on all tables in schema public from anon, authenticated;

-- --------------------------------------------------------------- perfis -----
grant select on public.perfis to authenticated;
grant update (nome, telefone, trocar_senha) on public.perfis to authenticated;

create policy "perfis: ver o próprio e quem divide conta"
on public.perfis for select to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1
    from public.conta_membros eu
    join public.conta_membros outro on outro.conta_id = eu.conta_id
    where eu.usuario_id = (select auth.uid()) and outro.usuario_id = perfis.id
  )
);

create policy "perfis: editar o próprio"
on public.perfis for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

-- --------------------------------------------------------------- contas -----
-- Criar conta só pela função criar_conta (que já faz a pessoa virar dona).
grant select on public.contas to authenticated;
grant update (razao_social, nome_fantasia) on public.contas to authenticated;

create policy "contas: ver as suas"
on public.contas for select to authenticated
using (privado.eh_membro(id));

create policy "contas: gestor edita"
on public.contas for update to authenticated
using (privado.eh_gestor(id))
with check (privado.eh_gestor(id));

-- -------------------------------------------------------- conta_membros -----
grant select, insert, delete on public.conta_membros to authenticated;

create policy "membros: ver os da própria conta"
on public.conta_membros for select to authenticated
using (usuario_id = (select auth.uid()) or privado.eh_membro(conta_id));

-- Gestor adiciona gerentes e funcionários; dono só nasce pela criar_conta.
create policy "membros: gestor adiciona"
on public.conta_membros for insert to authenticated
with check (privado.eh_gestor(conta_id) and papel <> 'dono');

create policy "membros: gestor remove, menos o dono"
on public.conta_membros for delete to authenticated
using (privado.eh_gestor(conta_id) and papel <> 'dono');

-- ---------------------------------------------------------- assinaturas -----
-- Só leitura: quem muda é o servidor, com a chave de serviço.
grant select on public.assinaturas to authenticated;

create policy "assinaturas: ver as da própria conta"
on public.assinaturas for select to authenticated
using (privado.eh_membro(conta_id));

-- ------------------------------------------------------------- ponto -----
grant select, insert, update on public.ponto_configuracoes to authenticated;

create policy "ponto config: membros veem"
on public.ponto_configuracoes for select to authenticated
using (privado.eh_membro(conta_id));

create policy "ponto config: gestor cria"
on public.ponto_configuracoes for insert to authenticated
with check (privado.eh_gestor(conta_id));

create policy "ponto config: gestor edita"
on public.ponto_configuracoes for update to authenticated
using (privado.eh_gestor(conta_id))
with check (privado.eh_gestor(conta_id));

grant select, insert, update, delete on public.ponto_escalas to authenticated;

create policy "escalas: membros veem"
on public.ponto_escalas for select to authenticated
using (privado.eh_membro(conta_id));

create policy "escalas: gestor cria"
on public.ponto_escalas for insert to authenticated
with check (privado.eh_gestor(conta_id));

create policy "escalas: gestor edita"
on public.ponto_escalas for update to authenticated
using (privado.eh_gestor(conta_id))
with check (privado.eh_gestor(conta_id));

create policy "escalas: gestor apaga"
on public.ponto_escalas for delete to authenticated
using (privado.eh_gestor(conta_id));

-- Funcionário não é apagado (tem batidas guardadas): desliga com ativo = false.
grant select, insert, update on public.ponto_funcionarios to authenticated;

create policy "funcionários: gestor vê todos, funcionário vê a si"
on public.ponto_funcionarios for select to authenticated
using (usuario_id = (select auth.uid()) or privado.eh_gestor(conta_id));

create policy "funcionários: gestor cadastra"
on public.ponto_funcionarios for insert to authenticated
with check (privado.eh_gestor(conta_id));

create policy "funcionários: gestor edita"
on public.ponto_funcionarios for update to authenticated
using (privado.eh_gestor(conta_id))
with check (privado.eh_gestor(conta_id));

-- Batidas: só leitura. Entram pela função bater_ponto; nunca mudam.
grant select on public.ponto_marcacoes to authenticated;

create policy "marcações: gestor vê todas, funcionário vê as suas"
on public.ponto_marcacoes for select to authenticated
using (
  privado.eh_gestor(conta_id)
  or exists (
    select 1 from public.ponto_funcionarios f
    where f.id = ponto_marcacoes.funcionario_id and f.usuario_id = (select auth.uid())
  )
);

-- Ajustes: funcionário pede para si; decisão só pela função decidir_ajuste.
grant select on public.ponto_ajustes to authenticated;
grant insert (conta_id, funcionario_id, tipo, horario, marcacao_id, motivo) on public.ponto_ajustes to authenticated;

create policy "ajustes: gestor vê todos, funcionário vê os seus"
on public.ponto_ajustes for select to authenticated
using (
  privado.eh_gestor(conta_id)
  or exists (
    select 1 from public.ponto_funcionarios f
    where f.id = ponto_ajustes.funcionario_id and f.usuario_id = (select auth.uid())
  )
);

create policy "ajustes: funcionário pede para si"
on public.ponto_ajustes for insert to authenticated
with check (
  exists (
    select 1 from public.ponto_funcionarios f
    where f.id = ponto_ajustes.funcionario_id
      and f.conta_id = ponto_ajustes.conta_id
      and f.usuario_id = (select auth.uid())
      and f.ativo
  )
  and (
    marcacao_id is null
    or exists (
      select 1 from public.ponto_marcacoes m
      where m.id = ponto_ajustes.marcacao_id and m.funcionario_id = ponto_ajustes.funcionario_id
    )
  )
);
