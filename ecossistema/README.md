# Ecossistema Lócus

Produtos vendidos para qualquer empresa, separados do escritório: **Lócus Ponto** (primeiro) e **Lócus Nota**.
O plano completo está no documento "Plano do Ecossistema Lócus".

## Onde fica cada coisa

Cada tecnologia tem a sua pasta, sem misturar:

| Pasta                                   | Tecnologia      | O que guarda                                                  |
| --------------------------------------- | --------------- | ------------------------------------------------------------- |
| `ecossistema/supabase/migrations/`      | SQL             | Banco do Ecossistema, em migrações numeradas (nunca editadas) |
| `ecossistema/supabase/functions/`       | TypeScript      | Funções no servidor (comprovante, AFD, AEJ, emitir nota)      |
| `web/ponto/`                            | HTML            | App do Lócus Ponto: `index.html`                              |
| `web/ponto/css/`                        | CSS             | Estilos do app                                                |
| `web/ponto/js/` e `web/ponto/js/telas/` | JavaScript      | Lógica, uma tela por arquivo                                  |
| `web/nota/`                             | HTML            | App do Lócus Nota: `index.html`                               |
| `web/nota/css/`                         | CSS             | Estilos do Nota                                               |
| `web/nota/js/` e `web/nota/js/telas/`   | JavaScript      | Lógica, uma tela por arquivo                                  |
| `web/compartilhado/`                    | CSS, JS, fontes | Marca e componentes usados por todos os apps                  |
| `testes/banco/ecossistema.sql`          | SQL             | Testes das regras de acesso do Ecossistema                    |
| `testes/banco/ecossistema-nota.sql`     | SQL             | Testes das regras de acesso do Lócus Nota                     |

## Banco

Mesmo projeto Supabase do escritório, em esquemas próprios (`ecossistema` e `ecossistema_privado`).
Ver [supabase/README.md](supabase/README.md).

## Lócus Ponto: o que já funciona

Endereço: `/ponto/` (ao lado de `/app/`). Telas em `web/ponto/js/telas/`:

| Tela         | Quem vê     | O que faz                                                                   |
| ------------ | ----------- | --------------------------------------------------------------------------- |
| `entrada.js` | Todos       | Entrar, criar acesso, cadastrar a empresa pelo CNPJ ou usar o código        |
| `bater.js`   | Funcionário | Relógio, botão de bater ponto com localização, batidas de hoje, comprovante |
| `hoje.js`    | Gestor      | Quem está trabalhando, atrasado, ausente ou de folga                        |
| `equipe.js`  | Gestor      | Funcionários com código de convite (WhatsApp), escalas e local da empresa   |
| `ajustes.js` | Todos       | Funcionário pede "esqueci de bater"; gestor aprova ou recusa                |
| `conta.js`   | Todos       | Dados, troca de empresa, teste grátis, tema e sair                          |

Contas (horas, atraso, escala do dia) ficam em `web/ponto/js/calculo.js`, testadas em
`testes/unidade/ponto-calculo.test.js`. Fotos das telas: `npm run visual:ponto`.

### Antes de abrir para clientes

1. Supabase → Project Settings → API → **Exposed schemas**: adicionar `ecossistema`.
2. Supabase → Authentication → **permitir cadastro** (hoje fechado por causa do escritório, ver decisão 0005).
   Quem se cadastra pelo Ponto ganha perfil de cliente sem empresa no escritório e não vê nada lá.
3. Próximas etapas: comprovante em PDF assinado, AFD/AEJ, atestados com foto, foto opcional na batida,
   aparelho fixo e registro no INPI.

## Lócus Nota: o que já funciona

Endereço: `/nota/` (ao lado de `/ponto/`). Mesmo login do Ponto. Telas em `web/nota/js/telas/`:

| Tela          | O que faz                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------- |
| `entrada.js`  | Entrar, criar acesso e cadastrar a empresa só com o CNPJ (o resto vem da Receita)             |
| `inicio.js`   | Botão de emitir, faturado do mês, notas do plano, limite do MEI, próxima guia, emitir de novo |
| `emitir.js`   | Passo a passo: serviço ou produto, para quem, o quê, quanto, conferir e emitir                |
| `notas.js`    | Notas do mês; detalhes, PDF, WhatsApp, cancelar e explicação simples quando a nota é recusada |
| `clientes.js` | Clientes (com CNPJ, o nome vem da Receita)                                                    |
| `itens.js`    | Serviços e produtos com o preço de sempre, código do serviço ou NCM                           |
| `guias.js`    | DAS do MEI ou do Simples, com código de barras e PIX para copiar                              |
| `conta.js`    | Dados das notas, plano, certificado digital, troca de empresa, tema e sair                    |

Regras sem tela, testadas em `testes/unidade/nota-*.test.js`:

- `calculo.js`: total da nota, resumo do mês, limite de R$ 81 mil do MEI, plano, mensagem do WhatsApp;
- `receita.js`: busca do CNPJ na BrasilAPI e conversão dos dados;
- `servicos.js`: código do serviço (LC 116) sugerido pela atividade (CNAE). **O contador confere antes de ir ao ar**;
- `erros-fiscais.js`: motivo técnico da recusa → explicação simples e onde corrigir.

Fotos das telas: `npm run visual:nota`.

### Emissor (servidor que manda as notas)

Fica em `ecossistema/emissor/` (Node.js): pega as notas "na_fila", emite direto no Sistema Nacional da
NFS-e (API grátis, sem fornecedor), gera o PDF (DANFSe, NT 008), grava número, PDF, XML ou o motivo da
recusa e atende os pedidos de cancelamento. O certificado A1 de cada empresa fica cifrado (AES-256-GCM).
Passo a passo e onde rodar: [emissor/README.md](emissor/README.md).

No app, o PDF e o XML abrem por link assinado e temporário (`web/nota/js/arquivos.js`); o WhatsApp leva
o link da consulta pública do governo.

### Antes de abrir o Lócus Nota

1. Migração `20261212225627_ecossistema_nota.sql` já aplicada no Supabase (12/12/2026).
2. Migração `20261215032253_ecossistema_nota_emissor.sql` (cofre, numeração da DPS, usuário
   `locus_emissor`, bucket `notas`): aplicada no Supabase em 15/12/2026.
3. Migração da procuração (`20261215160239_ecossistema_nota_procuracao.sql`): aplicada em 15/12/2026.
4. Testar o emissor na produção restrita com o certificado da procuradora (e-CPF do Paulo ou e-CNPJ da Lócus
   Tecnologia) e a procuração de um MEI de teste; depois colocar no ar.
5. Ligar as guias pelo Serpro (Integra Contador), junto com o Robô fiscal do escritório.
6. Contador responsável conferir [CONFERENCIA-CONTADOR.md](CONFERENCIA-CONTADOR.md) e as mensagens de
   `erros-fiscais.js`.
7. NF-e (nota de produto) fica para quando houver o primeiro cliente do plano Empresa.
