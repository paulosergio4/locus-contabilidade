# Histórico de versões

Formato: o que mudou, do mais novo para o mais antigo. Versões seguem `maior.menor.correção`.

## Em andamento · Ecossistema Lócus

- Lócus Nota: subir a tabela de produtos (ou de serviços) por planilha do Excel (.xlsx) ou .csv, em Serviços e produtos.
  Mostra antes quantos itens entram e quais linhas têm problema; item com o mesmo nome tem o preço atualizado. Lido no
  próprio navegador, sem biblioteca (`web/nota/js/planilha.js`). `VERSAO` do service worker passou para `locus-nota-v7`.
- Lócus Nota: compra de pacote pelo Asaas (decisão do Paulo, 29/12/2026). O dono ou o gerente paga por Pix, boleto ou
  cartão na página do Asaas e as notas entram no saldo quando o pagamento cai. Funções `nota-pacote-comprar` e
  `asaas-aviso` (começam no sandbox do Asaas), tabela `nota_pacote_pedidos`. Sem a chave do Asaas, o pedido continua
  pelo WhatsApp. `VERSAO` do service worker passou para `locus-nota-v7`.
- Lócus Nota: a entrada ocupa a tela toda e as barras de rolagem ficam escondidas (a barra aparecia no meio da janela
  em telas pequenas). A rolagem continua igual. `VERSAO` do service worker passou para `locus-nota-v6`.
- Banco do Ecossistema em `ecossistema/supabase/` (esquemas próprios no mesmo projeto Supabase): contas, membros e assinaturas,
  com cadastro da empresa pela própria pessoa (`criar_conta`) e 30 dias de teste.
- Lócus Ponto no banco: configuração, escalas, funcionários, batidas com NSR e hash encadeado que nunca mudam,
  e pedidos de ajuste aprovados pelo gestor.
- `npm run test:banco` testa também as regras de acesso do Ecossistema.
- Convite do funcionário por código de 8 letras e números, enviado pelo WhatsApp.
- App do Lócus Ponto em `web/ponto/`: entrada e cadastro da empresa, bater ponto com localização e
  comprovante, painel do dia, equipe e escalas, ajustes e conta. Testes das contas e fotos das telas.
- Espelho do mês com banco de horas, extras e faltas (contando ajustes aprovados), assinatura do
  funcionário guardada no banco e planilha para a folha.
- Lócus Nota em `web/nota/` (endereço `/nota/`): cadastro só com o CNPJ (dados da Receita pela BrasilAPI),
  passo a passo de emitir com uma pergunta por tela, "emitir de novo" em um toque, notas recusadas explicadas
  em português simples, clientes, serviços e produtos, guias e conta. Migração `20261212225627_ecossistema_nota.sql`
  (aplicada no Supabase em 12/12/2026) com testes de acesso em `testes/banco/ecossistema-nota.sql`. A emissão de verdade liga
  quando o fornecedor da API de notas for escolhido.
- Lócus Nota MEI passa a ter 5 notas por mês (R$ 29,90), e o teste grátis vira uma nota grátis (migração
  `20261212232751_ecossistema_nota_teste_uma_nota.sql`).
- Emissor do Lócus Nota em `ecossistema/emissor/` (Node.js, biblioteca open-nfse): NFS-e direto no Sistema
  Nacional, sem fornecedor. Fila, reenvio de pendências, conferência de envios sem resposta (nota nunca sai
  em dobro), cancelamento, PDF próprio (DANFSe, NT 008) e cofre do certificado A1 com AES-256-GCM.
  Migração `20261215032253_ecossistema_nota_emissor.sql` aplicada no Supabase em 15/12/2026.
- App do Nota abre PDF e XML por link assinado; o WhatsApp leva o link da consulta pública do governo.
- Lócus Nota emite por **procuração**: a Lócus Tecnologia tem um certificado A1 e emite pelas empresas que a
  autorizaram na Receita (o MEI não precisa de certificado). App com "Autorizar a Lócus" (Conta, aviso no Início e
  passo antes de emitir), emissor escolhe o certificado (próprio ou da procuradora) e trata o erro E0718. Migração
  `20261215160239_ecossistema_nota_procuracao.sql` aplicada no Supabase em 15/12/2026. Demonstração das telas sem banco:
  `npm run demo:nota`.
- Lócus Nota em **pacotes de notas**, como no site: 10 notas por R$ 29,90 ou 50 por R$ 79,90, sem mensalidade, notas
  que não vencem e a primeira grátis. Saldo no Início e na Conta, folha "Comprar notas" (pedido pelo WhatsApp) e aviso
  quando as notas acabam. Migração `20261229101642_ecossistema_nota_pacotes.sql` (aplicada no Supabase em 29/12/2026).
- Lócus Nota em **pré-lançamento**: chave no banco (`nota_lancamento`) que só deixa pedir nota depois do lançamento,
  com lista de empresas do piloto. O app avisa e não envia a nota enquanto a emissão não abre. Migração
  `20261229001215_ecossistema_nota_lancamento.sql` (aplicada no Supabase em 29/12/2026). `VERSAO` do service worker do Nota passou para `locus-nota-v5`.
- Ponto: página própria de senha nova (`web/ponto/nova-senha.html`) para o link de "Esqueci minha senha".
  Antes o formulário aparecia dentro do app e era coberto pela tela seguinte enquanto o app carregava.
  Mostra a conta, confere as duas senhas, avisa quando o link venceu e leva ao Ponto já logado.
  `VERSAO` do service worker passou para `locus-ponto-v9`.
- Ponto: abre direto em "Bater ponto" (`web/ponto/js/rotas.js`). O gestor que não bate ponto continua abrindo no "Hoje".
  O app instalado também começa nessa tela (`start_url` do manifest).
- Ponto: botão "Instalar no celular" na entrada e na Conta (`web/ponto/js/instalar.js`). No Android abre a instalação
  do navegador; no iPhone mostra o passo a passo do Safari. Some quando o Ponto já está instalado.
  `VERSAO` do service worker passou para `locus-ponto-v10`.
- Ponto: entrar com a digital (ou o rosto/PIN do celular), pelas passkeys do Supabase (`web/ponto/js/digital.js`).
  Depois de entrar com a senha, o Ponto pergunta uma vez se a pessoa quer usar a digital; em Conta dá para ligar
  e tirar aparelhos. A entrada com CPF/e-mail e senha continua valendo.
- Ponto: toda vez que abre, pede a digital ou a senha (`web/ponto/js/trava.js`), e de novo quando volta depois de
  1 minuto fora. O acesso guardado no aparelho é encerrado, não só escondido. Exceções: link de confirmação do
  e-mail e a volta da página de senha nova. `VERSAO` do service worker passou para `locus-ponto-v11`.
- Design (regras de tela): o app do escritório passa a seguir o padrão do Ponto. Botão principal em oliva com texto
  claro, títulos em Mulish Light e "Esqueci a senha", "Voltar" e "Sair" como link discreto; o `ponto.css` deixou
  de repetir essas regras. Cinza fraco (`--dim`) mais escuro e abas e títulos de seção em 12 px, para passar de 4,5:1.
  Cobre só no ponto do logo: foco, abas, selos, avisos, ícones e barras do site voltaram ao oliva e à sálvia;
  o número sobre as abas ficou vermelho, como aviso.
  Site: menu de três linhas no celular (abaixo de 860 px) e o cabeçalho fixo não cobre mais o título da seção.
  `VERSAO` dos service workers: `locus-app-v8` e `locus-ponto-v12`.
- Ponto: pedido "Uma batida está errada" (tira da conta uma batida a mais ou no horário errado; a original
  continua guardada). Abre em Ajustes ou tocando no dia do espelho, que também oferece "Esqueci de bater" já com
  o dia preenchido. Dia com número ímpar de batidas aparece destacado como "Sem par", com aviso acima da lista.
  `VERSAO` do service worker passou para `locus-ponto-v17`.
- Ponto: em Equipe, o gestor toca no funcionário que já usa o app e muda o cargo (funcionário, gerente ou RH),
  pela função `mudar_cargo` no banco. O cargo do dono e o próprio cargo não mudam. O cargo aparece na lista.
- Ponto: os números do quadro do espelho (trabalhadas, banco de horas, faltas) ficam numa linha só e diminuem em
  tela estreita. `VERSAO` do service worker passou para `locus-ponto-v18`.

## 0.2.0 · 16/11/2026

Identidade visual "Natural e neutra" em todo o sistema.

- Logo novo: L de eixos fino com o ponto cobre, no site, no app, no painel, nos ícones do app e no favicon.
- Cores: bege e linho de base, verde-sálvia nos destaques, cinza quente nos textos de apoio, cobre só no ponto.
  Os temas claro e escuro foram ajustados para a nova paleta.
- Fonte Mulish servida pelo próprio site (`web/compartilhado/fontes/`), sem Google Fonts: abre sem internet no
  app e não envia o endereço de quem visita para terceiros.
- Imagens da marca em `web/marca/` (usadas, por exemplo, na assinatura de e-mail).
- App: `VERSAO` do service worker passou para `locus-app-v2`, para os aparelhos baixarem o visual novo.
- Painel: os cartões do topo não mostram mais os números de exemplo depois de abrir a planilha.

## 0.1.0 · 29/10/2026

Primeira versão do projeto Lócus Contabilidade separado do repositório `meus-projetos`.

- Banco no Supabase: tabelas do escritório, regras de acesso, armazenamento privado e gatilhos de aviso, com testes.
- App de verdade para cliente e equipe, instalável no celular e no computador.
- Cliente: início com avisos, guias com código e PIX, envio de documentos, painel, pedidos e conversa, arquivo e perfil.
- Equipe: carteira de clientes, acesso por senha provisória, entrada de documentos, publicação de guias e
  relatórios, chamados, prazos e contatos do site.
- Site: formulário de contato gravando no banco, com consentimento e aviso de privacidade.
- Painel: abre direto a planilha publicada para o cliente.
- Padrões: ESLint, Stylelint, Prettier, checagem de tipos, testes e GitHub Actions.
