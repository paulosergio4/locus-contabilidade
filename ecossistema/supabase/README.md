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

| `nota_empresas` | Dados fiscais da empresa (regime, CNAE, cidade, código do serviço) | Membros | Gestor |
| `nota_clientes` | Quem recebe as notas | Membros | Membros (gestor apaga) |
| `nota_itens` | Serviços e produtos com preço, código ou NCM | Membros | Membros (gestor apaga) |
| `nota_emitidas` | Pedidos e notas emitidas | Membros | Membros pedem; só o servidor muda a situação |
| `nota_guias` | DAS do MEI e do Simples | Membros | Só o servidor |
| `nota_certificados` | Titular e validade do certificado A1 | Membros | Só o servidor (o arquivo fica com o emissor) |
| `nota_pacotes` | Pacotes de notas pagos (10 ou 50 notas) | Membros | Só a Lócus (`nota_creditar_pacote`) |
| `nota_lancamento` | Linha única: a emissão está aberta para todos? | Todos | Só o painel do Supabase |

Só o emissor (usuário `locus_emissor`), no esquema `ecossistema_privado`:

| Tabela                    | Guarda                                                                         |
| ------------------------- | ------------------------------------------------------------------------------ |
| `nota_certificados_cofre` | Certificado A1 e senha de cada empresa, cifrados (a chave fica só no servidor) |
| `nota_dps_numero`         | Último número da DPS por CNPJ e série (`nota_proximo_dps`, atômica)            |
| `nota_pendentes`          | Envios que falharam por rede ou governo, para reenviar                         |
| `nota_empresa_tributos`   | Alíquota do ISS e percentual do Simples (ME/EPP), conferidos pela Lócus        |
| `nota_testadores`         | Empresas do piloto, que emitem antes do lançamento (só o painel mexe)          |

PDF e XML ficam no bucket privado `notas` (`<conta>/<nota>.pdf`); quem é da empresa baixa por link assinado.

"Gestor" = dono ou gerente da conta.

## Regras do Lócus Nota no banco

- O app só insere o pedido. O gatilho `nota_a_conferir_lancamento` recusa o pedido antes do lançamento (menos para
  as empresas do piloto). Depois o gatilho `nota_preparar` confere a assinatura, soma o valor dos itens, limpa o
  CPF/CNPJ do cliente, confere o saldo e coloca na fila.
- **Cobrança por pacotes** (sem mensalidade, as notas não vencem): saldo = 1 nota grátis + notas dos pacotes pagos −
  notas pedidas que não foram recusadas (`nota_saldo`). Nota recusada não gasta; cancelada gasta. Sem saldo, o pedido
  é recusado com "Suas notas acabaram". A coluna `extra` e a função `nota_limite` ficaram sem uso.
- **Compra pelo Asaas** (migração `20261230114939_ecossistema_nota_compra_asaas.sql`, aplicada no Supabase em 30/12/2026): o dono ou o gerente toca no
  pacote, a função `nota-pacote-comprar` pede ao banco (`nota_pedir_pacote`, preço só do banco, reaproveita o pedido
  que espera pagamento), cria o cliente e a cobrança no Asaas e devolve o link. O pedido fica em
  `nota_pacote_pedidos` e só vira pacote quando o Asaas avisa a função `asaas-aviso`, que lê a cobrança de novo e
  chama `nota_pacote_pago` (registra pelo `nota_creditar_pacote`) ou `nota_pacote_cancelado` (vencida, apagada ou
  devolvida; se já estava paga, o pacote sai do saldo). Sem a chave do Asaas no servidor, o app volta a mandar o
  pedido pelo WhatsApp. Segredos das funções: `ASAAS_CHAVE`, `ASAAS_AMBIENTE` (`sandbox` ou `producao`) e
  `ASAAS_TOKEN_AVISO`. `asaas-aviso` é publicada com "Verify JWT" desligado (a proteção é o token do aviso).
- O plano diz o tipo de empresa: `mei` (só nota de serviço) ou `empresa` (Simples, também nota de produto).
- Nota de produto só no plano Empresa, com CPF/CNPJ do cliente e NCM em cada item.
- Nota não é alterada nem apagada pelo app. Cancelar é um pedido (`nota_pedir_cancelamento`, só gestor, motivo
  com pelo menos 15 letras); quem cancela é o servidor.
- `nota_comecar` liga o Nota numa empresa (nova ou que já usa o Ponto) com uma nota grátis de teste e plano pelo regime.

## Comandos da Lócus no SQL Editor (Lócus Nota)

```sql
-- Registrar um pacote pago (10 notas por R$ 29,90 ou 50 por R$ 79,90). O id da empresa está em ecossistema.contas.
select ecossistema_privado.nota_creditar_pacote('<id da empresa>', 10, 2990, 'pix 29/12/2026');

-- Colocar uma empresa no piloto (emite antes do lançamento) e tirar.
insert into ecossistema_privado.nota_testadores (conta_id) values ('<id da empresa>');
delete from ecossistema_privado.nota_testadores where conta_id = '<id da empresa>';

-- Lançamento: abrir a emissão para todo mundo (só depois do teste na produção restrita e com o emissor rodando).
update ecossistema.nota_lancamento set emissao_aberta = true, atualizado_em = now();
```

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
- Para o **Lócus Nota**, adicionar também `https://contabilidadelocus.com.br/nota/**` em Redirect URLs (confirmação
  de e-mail e senha nova do Nota voltam para `/nota/`).
- Quem é membro da empresa (inclusive funcionário com login do Ponto) pode pedir nota e ver as notas da empresa no
  Nota; cancelar e mudar os dados da empresa é só do dono ou gerente.
- Quem se cadastra no Ecossistema também ganha uma linha em `public.perfis` do escritório (papel cliente, sem
  empresa). Ela não dá acesso a nada do escritório.
- Separar num projeto próprio quando houver o plano Pro: as migrações já estão isoladas por esquema.

## Aplicado no projeto

Todas as migrações desta pasta foram aplicadas (a do emissor, `20261215032253_ecossistema_nota_emissor.sql`, em 15/12/2026) no projeto `locus-contabilidade` pelo conector do Supabase. Os
nomes dos arquivos usam a mesma data e hora registradas no banco. Migrações novas do Ecossistema seguem o mesmo
caminho (conector ou SQL Editor); o `supabase db push` só conhece a pasta `supabase/` do escritório.
