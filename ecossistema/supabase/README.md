# Supabase do Ecossistema

Banco do Lócus Ponto e do Lócus Nota. Fica no **mesmo projeto Supabase do escritório** (`locus-contabilidade`),
mas em esquemas próprios: `ecossistema` (tabelas e funções chamadas pelo app) e `ecossistema_privado`
(funções auxiliares). Nada do escritório é alterado. O login (auth) é o mesmo.

- `migrations/`: o banco inteiro, em ordem. Cada arquivo é uma mudança e nunca é editado depois de aplicado.
- `functions/`: funções no servidor. `ponto-entrar` deixa entrar com CPF e senha (troca o CPF pelo e-mail só no servidor; publicada com "Verify JWT" desligado).

Testar antes de aplicar: `npm run test:banco` (aplica escritório e Ecossistema no mesmo banco e testa os dois).

## Tabelas

| Tabela                | Guarda                                          | Quem lê                              | Quem escreve                                             |
| --------------------- | ----------------------------------------------- | ------------------------------------ | -------------------------------------------------------- |
| `perfis`              | Uma linha por login (com CPF, para entrar)      | A própria pessoa e quem divide conta | A própria pessoa (nome, telefone; CPF por `definir_cpf`) |
| `contas`              | Empresa assinante (CNPJ ou CPF)                 | Membros                              | Função `criar_conta`; gestor edita o nome                |
| `conta_membros`       | Quem acessa a conta: dono, gerente, funcionário | Membros                              | Gestor (nunca cria outro dono)                           |
| `assinaturas`         | Produto, plano e situação do pagamento          | Membros                              | Só o servidor                                            |
| `ponto_configuracoes` | Formas de bater, local e raio da empresa        | Membros                              | Gestor                                                   |
| `ponto_escalas`       | Jornadas (semanal ou 12x36)                     | Membros                              | Gestor                                                   |
| `ponto_funcionarios`  | Funcionários, CPF e escala                      | Gestor; funcionário vê a si          | Gestor (desliga com `ativo`, não apaga)                  |
| `ponto_marcacoes`     | Batidas originais com NSR e hash                | Gestor; funcionário vê as suas       | Só a função `bater_ponto`; nunca mudam                   |
| `ponto_ajustes`       | Pedidos de correção                             | Gestor; funcionário vê os seus       | Funcionário pede; gestor decide pela `decidir_ajuste`    |

"Gestor" = dono ou gerente da conta.

## Regras da Portaria 671 já no banco

- NSR sequencial por empresa, sem repetir nem pular, mesmo com batidas ao mesmo tempo.
- Hash SHA-256 de cada batida, encadeado com o da anterior.
- Hora do servidor, nunca a do celular.
- Batida não pode ser alterada nem apagada, nem pelo dono do banco (gatilho `ponto_marcacoes_imutavel`).
- Fora da área não bloqueia a batida: só marca `fora_da_area`.

## Antes de o app do Ponto ir ao ar

- Em **Project Settings → API → Exposed schemas**, adicionar `ecossistema`, para o app conseguir chamar as tabelas e funções.
- Em **Authentication → URL Configuration → Redirect URLs**, adicionar `https://contabilidadelocus.com.br/ponto/**`.
  O link de "Esqueci minha senha" volta para `ponto/nova-senha.html`, onde a pessoa cria a senha nova; sem esse
  endereço na lista, o Supabase manda a pessoa para a Site URL e ela não vê o formulário.
- Para **entrar com a digital** (passkeys, `web/ponto/js/digital.js`): em **Authentication → Passkeys**, ligar
  **Enable Passkey authentication** com Relying Party Display Name `Lócus`, Relying Party ID `contabilidadelocus.com.br`
  e Relying Party Origins `https://contabilidadelocus.com.br`. Não trocar o Relying Party ID depois: todas as digitais
  ligadas deixariam de valer.
- Quem se cadastra no Ecossistema também ganha uma linha em `public.perfis` do escritório (papel cliente, sem
  empresa). Ela não dá acesso a nada do escritório.
- Separar num projeto próprio quando houver o plano Pro: as migrações já estão isoladas por esquema.

## Aplicado no projeto

Todas as migrações desta pasta foram aplicadas em 12/12/2026 no projeto `locus-contabilidade` pelo conector do Supabase. Os
nomes dos arquivos usam a mesma data e hora registradas no banco. Migrações novas do Ecossistema seguem o mesmo
caminho (conector ou SQL Editor); o `supabase db push` só conhece a pasta `supabase/` do escritório.
