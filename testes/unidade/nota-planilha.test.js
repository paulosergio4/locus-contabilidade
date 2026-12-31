// Testes da leitura da tabela de produtos e serviços (web/nota/js/planilha.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  centavosDaPlanilha,
  codigoDeServico,
  itensDaPlanilha,
  lerArquivo,
  linhasDoCsv,
  modeloCsv,
  textoDoCsv,
} from "../../web/nota/js/planilha.js";

const empresa = { podeProduto: true };

test("centavosDaPlanilha: jeitos de escrever o preço", () => {
  assert.equal(centavosDaPlanilha("R$ 1.234,56"), 123456);
  assert.equal(centavosDaPlanilha("39,9"), 3990);
  assert.equal(centavosDaPlanilha("39.90"), 3990);
  assert.equal(centavosDaPlanilha("1.500"), 150000);
  assert.equal(centavosDaPlanilha(""), null);
  assert.ok(Number.isNaN(centavosDaPlanilha("dez reais")));
});

test("codigoDeServico: normaliza para 06.01", () => {
  assert.equal(codigoDeServico("6.01"), "06.01");
  assert.equal(codigoDeServico("0601"), "06.01");
  assert.equal(codigoDeServico("06,01"), "06.01");
  assert.equal(codigoDeServico("601"), null);
});

test("linhasDoCsv: ponto e vírgula, aspas e quebra de linha do Windows", () => {
  const l = linhasDoCsv('\uFEFFNome;Preço\r\n"Bolo; de ""milho""";12,50\r\nPão;1\r\n');
  assert.deepEqual(l, [
    ["Nome", "Preço"],
    ['Bolo; de "milho"', "12,50"],
    ["Pão", "1"],
  ]);
  assert.deepEqual(linhasDoCsv("a,b\n1,2"), [
    ["a", "b"],
    ["1", "2"],
  ]);
});

test("textoDoCsv: CSV do Excel em português (Windows-1252)", () => {
  const ansi = new Uint8Array([0x50, 0x72, 0x65, 0xe7, 0x6f]); // "Preço"
  assert.equal(textoDoCsv(ansi), "Preço");
  assert.equal(textoDoCsv(new TextEncoder().encode("Preço")), "Preço");
});

test("itensDaPlanilha: produtos com NCM, recusas com o número da linha", () => {
  const linhas = linhasDoCsv(
    [
      "Nome;Preço;NCM;Unidade",
      "Camiseta;39,90;6109.10.00;un",
      "Sem NCM;10,00;;UN",
      "NCM curto;10,00;6109;UN",
      ";5,00;61091000;UN",
      "Camiseta;41,00;61091000;UN",
      "Preço ruim;abc;61091000;UN",
      "Sem preço;;61091000;",
      ";;;",
    ].join("\n"),
  );
  const r = itensDaPlanilha(linhas, empresa);
  assert.equal(r.erro, null);
  assert.deepEqual(r.itens, [
    {
      tipo: "produto",
      descricao: "Camiseta",
      valor_centavos: 3990,
      ncm: "61091000",
      servico_codigo: null,
      unidade: "UN",
    },
    {
      tipo: "produto",
      descricao: "Sem preço",
      valor_centavos: null,
      ncm: "61091000",
      servico_codigo: null,
      unidade: "UN",
    },
  ]);
  assert.deepEqual(
    r.recusadas.map((x) => x.linha),
    [3, 4, 5, 6, 7],
  );
  assert.match(r.recusadas[0].motivo, /falta o NCM/);
  assert.match(r.recusadas[3].motivo, /repetido/);
});

test("itensDaPlanilha: serviços sem coluna NCM", () => {
  const r = itensDaPlanilha(
    linhasDoCsv("Serviço;Valor;Código do serviço\nCorte;40;6.01\nEscova;30;"),
    empresa,
  );
  assert.deepEqual(
    r.itens.map((i) => [i.tipo, i.descricao, i.valor_centavos, i.servico_codigo]),
    [
      ["servico", "Corte", 4000, "06.01"],
      ["servico", "Escova", 3000, null],
    ],
  );
});

test("itensDaPlanilha: MEI não cadastra produto", () => {
  const r = itensDaPlanilha(linhasDoCsv("Nome;NCM\nCaneca;69120000"), {
    podeProduto: false,
    motivoSemProduto: "produto é só para empresa",
  });
  assert.equal(r.itens.length, 0);
  assert.equal(r.recusadas[0].motivo, "produto é só para empresa");
});

test("itensDaPlanilha: sem título conhecido avisa", () => {
  assert.match(
    itensDaPlanilha(
      [
        ["a", "b"],
        ["1", "2"],
      ],
      empresa,
    ).erro ?? "",
    /primeira linha/,
  );
});

test("lerArquivo: Excel (.xlsx) com título acima da tabela", async () => {
  const bytes = await readFile(new URL("./dados/produtos.xlsx", import.meta.url));
  const linhas = await lerArquivo({
    name: "produtos.xlsx",
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  });
  const r = itensDaPlanilha(linhas, empresa);
  assert.deepEqual(
    r.itens.map((i) => [i.descricao, i.valor_centavos, i.ncm, i.unidade]),
    [
      ["Camiseta Branca P", 3990, "61091000", "UN"],
      ["Caneca & café", 2500, "69120000", "UN"],
      ["Ação ß", 123450, "61091000", "CX"],
    ],
  );
  assert.deepEqual(r.recusadas, [{ linha: 6, motivo: "falta o NCM (8 números)" }]);
});

test("lerArquivo: CSV do modelo volta os itens do modelo", async () => {
  const bytes = new TextEncoder().encode(modeloCsv(true));
  const linhas = await lerArquivo({ name: "modelo.csv", arrayBuffer: async () => bytes.buffer });
  assert.equal(itensDaPlanilha(linhas, empresa).itens.length, 2);
  const servicos = new TextEncoder().encode(modeloCsv(false));
  const l2 = await lerArquivo({ name: "m.csv", arrayBuffer: async () => servicos.buffer });
  assert.equal(itensDaPlanilha(l2, { podeProduto: false }).itens.length, 2);
});

test("lerArquivo: .xls antigo pede para salvar de outro jeito", async () => {
  await assert.rejects(lerArquivo({ name: "velho.xls", arrayBuffer: async () => new ArrayBuffer(4) }), /xls/);
});
