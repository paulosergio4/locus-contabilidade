# Supabase do Ecossistema

Banco do Lócus Ponto e do Lócus Nota. Fica no **mesmo projeto Supabase do escritório** (`locus-contabilidade`),
mas em esquemas próprios: `ecossistema` (tabelas e funções chamadas pelo app) e `ecossistema_privado`
(funções auxiliares). Nada do escritório é alterado. O login (auth) é o mesmo.

- `migrations/`: o banco inteiro, em ordem. Cada arquivo é uma mudança e nunca é editado depois de aplicado.
- `functions/`: funções no servidor. `ponto-entrar` deixa entrar com CPF e senha (troca o CPF pelo e-mail só no servidor; publicada com "Verify JWT" desligado).
  `nota-pacote-comprar` (Verify JWT ligado) e `asaas-aviso` (Verify JWT desligado, protegida pelo token do aviso)
  cuidam da compra de pacotes no Asaas; as regras ficam em `functions/_compartilhado/asaas.js`, testadas em
  `testes/unidade/nota-asaas.test.js`. Segredos: `ASAAS_CHAVE`, `ASAAS_AMBIENTE` (`sandbox` ou `producao`) e
  `ASAAS_TOKEN_AVISO`.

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
| `nota_pacotes` | Pacotes de notas comprados e a nota grátis | Membros | Só o servidor (o dono pede pela `nota_pedir_pacote`) |

Só o emissor (usuário `locus_emissor`), no esquema `ecossistema_privado`:

| Tabela                    | Guarda                                                                         |
| ------------------------- | ------------------------------------------------------------------------------ |
| `nota_certificados_cofre` | Certificado A1 e senha de cada empresa, cifrados (a chave fica só no servidor) |
| `nota_dps_numero`         | Último número da DPS por CNPJ e série (`nota_proximo_dps`, atômica)            |
| `nota_pendentes`          | Envios que falharam por rede ou governo, para reenviar                         |
| `nota_empresa_tributos`   | Alíquota do ISS e percentual do Simples (ME/EPP), conferidos pela Lócus        |

PDF e XML ficam no bucket privado `notas` (`<conta>/<nota>.pdf`); quem é da empresa baixa por link assinado.

"Gestor" = dono ou gerente da conta.

## Regras do Lócus Nota no banco

- O app só insere o pedido. O gatilho `nota_preparar` confere a assinatura e o plano, soma o valor dos itens,
  limpa o CPF/CNPJ do cliente, confere o saldo de notas e coloca na fila. Sem saldo, recusa com o aviso de comprar.
- Pacotes pré-pagos (`nota_pacotes`): 10 notas por R$ 29,90 ou 50 por R$ 79,90 (`nota_pacote_oferta`), pagos
  uma vez pelo Asaas. Saldo (`nota_saldo`) = notas dos pacotes pagos − notas pedidas que não foram recusadas.
  As notas não vencem. Ligar o Nota (`nota_comecar`) dá um pacote de 1 nota grátis, uma vez por empresa.
- Compra: o app chama a função `nota-pacote-comprar`, que pede o pacote ao banco (`nota_pedir_pacote`, só dono
  ou gerente; reaproveita o que espera pagamento), cria o cliente e a cobrança no Asaas e devolve o link de pagar.
  O Asaas avisa a função `asaas-aviso`, que lê a cobrança de novo no Asaas e chama `nota_pacote_pago` (põe as
  notas no saldo e ativa a assinatura) ou `nota_pacote_cancelado` (vencida, apagada ou devolvida).
- Nota de produto só no plano Empresa, com CPF/CNPJ do cliente e NCM em cada item.
- Nota não é alterada nem apagada pelo app. Cancelar é um pedido (`nota_pedir_cancelamento`, só gestor, motivo
  com pelo menos 15 letras); quem cancela é o servidor.
- `nota_comecar` liga o Nota numa empresa (nova ou que já usa o Ponto) com uma nota grátis de teste e plano pelo regime.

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

Todas as migrações desta pasta foram aplicadas (a do emissor, `20261215032253_ecossistema_nota_emissor.sql`, em 15/12/2026) no projeto `locus-contabilidade` pelo conector do Supabase. Os
nomes dos arquivos usam a mesma data e hora registradas no banco. Migrações novas do Ecossistema seguem o mesmo
caminho (conector ou SQL Editor); o `supabase db push` só conhece a pasta `supabase/` do escritório.
