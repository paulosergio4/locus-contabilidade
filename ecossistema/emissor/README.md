# Emissor do Lócus Nota

Programa que roda num servidor (Node.js) e manda as notas de serviço do Lócus Nota direto para o
**Sistema Nacional da NFS-e** (Sefin Nacional), pela API oficial e grátis, sem fornecedor no meio.
Usa a biblioteca [open-nfse](https://fm-s.github.io/open-nfse/) (MIT).

## Quem assina: procuração (padrão) ou certificado próprio

O MEI quase nunca tem certificado digital, e a API nacional exige um. Por isso a **Lócus Tecnologia
tem um certificado A1** e emite **como procuradora**: cada empresa autoriza a Lócus uma vez no Portal
de Serviços da Receita (Controle de acesso → Minhas autorizações → Nova autorização, serviços da NFS-e),
e o app guia o passo a passo (`web/nota/js/procuracao.js`). Base: FAQ oficial da NFS-e, Assuntos 17.7,
28.2 e 28.6. A Lócus precisa **aceitar** cada autorização no mesmo portal (até 30 dias).

- Empresa com certificado próprio no cofre → usa o dela.
- Senão, empresa que autorizou (`informada` ou `confirmada`) → usa o certificado da procuradora.
- Senão → a nota é recusada com o passo a passo ("Falta autorizar a Lócus").
- Nota aceita por procuração → a procuração vira `confirmada`. Erro E0718 → `recusada` e o app pede de novo.
- O cancelamento sai em nome da procuradora (a conferir na produção restrita: há relatos de erro 500).
- Antes de a Lócus Tecnologia ter CNPJ, dá para testar com um **e-CPF** como procurador.

## O que ele faz, a cada ciclo (30 s)

1. **Reenvia pendências**: notas e cancelamentos que falharam por rede ou instabilidade do governo.
2. **Confere envios sem resposta**: se o emissor caiu no meio de um envio, pergunta ao governo se
   aquela DPS virou nota. Se virou, grava. Se não, devolve a nota para a fila.
3. **Emite a fila** (`nota_emitidas` em `na_fila`): monta a DPS, valida sem enviar, reserva o
   número, envia, gera o PDF (DANFSe, NT 008) e grava número, chave, PDF, XML ou o motivo da recusa.
4. **Cancela** as notas que o cliente pediu (`cancelando`) e refaz o PDF com a tarja de cancelada.
5. **Refaz PDFs** que faltaram (Storage fora do ar na hora).

Uma nota **nunca é emitida duas vezes**: o número da DPS é gravado na nota antes do envio, e uma nota
marcada só volta para a fila depois de o governo confirmar que aquela DPS não virou nota.

## Arquivos

| Arquivo                     | O que faz                                                          |
| --------------------------- | ------------------------------------------------------------------ |
| `js/rodar.js`               | Ponto de partida: um ciclo a cada 30 s (ou `--uma-vez`)            |
| `js/processar.js`           | O ciclo: emitir, conferir, reenviar, cancelar, refazer PDF         |
| `js/montar-nota.js`         | Nota do app → pedido de emissão (código nacional, regime, valores) |
| `js/banco.js`               | Todo o SQL do emissor (usuário `locus_emissor`)                    |
| `js/clientes.js`            | Um cliente da API por empresa, com o certificado do cofre          |
| `js/cofre.js`               | Cifra e decifra o certificado A1 (AES-256-GCM)                     |
| `js/arquivos.js`            | Grava PDF e XML no bucket privado `notas`                          |
| `js/guardar-certificado.js` | Comando para guardar o certificado de uma empresa                  |
| `js/testar-restrita.js`     | Teste de ponta a ponta (cliente falso ou produção restrita)        |
| `js/gerar-chave.js`         | Gera a chave do cofre                                              |
| `testes/`                   | Testes com o cliente falso da biblioteca e banco em memória        |

## Onde rodar

**Recomendado: um worker Node sempre ligado** (Render Background Worker, a partir de US$ 7/mês).

Por que não no Supabase Edge Functions: a biblioteca precisa do Node (conexão mTLS com o certificado
pelo `undici`, validação de XML e geração de PDF), e as funções do Supabase rodam em Deno, com limite
de tempo e de memória, sem garantia de suporte a certificado de cliente. Daria para tentar, mas seria
reescrever partes da biblioteca e lutar contra limites. Um processo Node simples é mais barato de manter.

Para testar no começo, ele também roda no seu computador (veja abaixo). Para notas valendo, precisa
de um servidor sempre ligado.

## Passo a passo para colocar no ar

1. **Migrações**: a do emissor (`20261215032253_ecossistema_nota_emissor.sql`) já está aplicada; a da
   procuração (`20261215160239_ecossistema_nota_procuracao.sql`) também, em 15/12/2026.
2. **Dar senha ao usuário do emissor**, no SQL Editor do Supabase (escolha uma senha forte e guarde
   no gerenciador de senhas; não cole a senha em nenhum arquivo do repositório):
   `alter role locus_emissor login password '...';`
3. **Gerar a chave do cofre**: `npm run gerar-chave` e guardar no gerenciador de senhas.
4. **Preencher as variáveis** (modelo em `.env.exemplo`). A conexão do banco é a do botão
   **Connect → Session pooler**, trocando o usuário por `locus_emissor.cksyhdpqxxrxyjwsprgj`.
5. **Guardar o certificado da Lócus (procuradora)**:
   `npm run guardar-certificado -- --procuradora --pfx <arquivo.pfx>` (a senha é pedida sem aparecer).
   Empresa que preferir o próprio certificado: `npm run guardar-certificado -- --conta <id> --pfx <arquivo.pfx>`.
6. **Rodar**: `npm run rodar` (ou `npm run uma-vez` para um ciclo só).
7. **Produção**: só trocar `NFSE_AMBIENTE=producao` depois dos testes na produção restrita.

## Testes

```bash
npm test                                   # cliente falso + banco em memória
npm run testar -- --falso                  # nota de ponta a ponta, sem certificado (PDF em saida-teste/)
npm run testar -- --pfx cert.pfx --cancelar  # produção restrita do governo (precisa de A1)
```

Os testes do banco (regras do usuário `locus_emissor`, cofre e bucket) ficam em
`testes/banco/ecossistema-nota-emissor.sql` e rodam com `npm run test:banco` na raiz.
