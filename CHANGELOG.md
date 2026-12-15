# Histórico de versões

Formato: o que mudou, do mais novo para o mais antigo. Versões seguem `maior.menor.correção`.

## Em andamento · Ecossistema Lócus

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
