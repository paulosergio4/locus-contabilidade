// Conversão dos dados da Receita (BrasilAPI) para o cadastro do Lócus Nota.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarCnpj, empresaDaReceita, nomeProprio } from "../../web/nota/js/receita.js";

// Resposta no formato da BrasilAPI (campos reduzidos).
const MEI = {
  razao_social: "MARIA DA SILVA 52998224725",
  nome_fantasia: "SALAO DA MARI",
  opcao_pelo_mei: true,
  opcao_pelo_simples: true,
  cnae_fiscal: 9602501,
  cnae_fiscal_descricao: "Cabeleireiros, manicure e pedicure",
  descricao_tipo_de_logradouro: "RUA",
  logradouro: "PADRE JOAO",
  numero: "120",
  complemento: "",
  bairro: "CENTRO",
  municipio: "POMPEU",
  codigo_municipio_ibge: 3152006,
  uf: "MG",
  cep: "35640000",
  email: "MARI@EXEMPLO.COM",
  ddd_telefone_1: "3799990000",
  descricao_situacao_cadastral: "ATIVA",
};

test("MEI ativo: regime, atividade, endereço e cidade", () => {
  const e = empresaDaReceita(MEI);
  assert.equal(e.regime, "mei");
  assert.equal(e.cnae, "9602501");
  assert.equal(e.logradouro, "Rua Padre Joao");
  assert.equal(e.municipio, "Pompeu");
  assert.equal(e.municipio_ibge, "3152006");
  assert.equal(e.cep, "35640000");
  assert.equal(e.email, "mari@exemplo.com");
  assert.equal(e.ativa, true);
});

test("Simples sem MEI, CNAE com 6 dígitos e empresa baixada", () => {
  const e = empresaDaReceita({
    ...MEI,
    opcao_pelo_mei: false,
    cnae_fiscal: 111301,
    descricao_situacao_cadastral: "BAIXADA",
  });
  assert.equal(e.regime, "simples");
  assert.equal(e.cnae, "0111301");
  assert.equal(e.ativa, false);
  assert.equal(
    empresaDaReceita({ ...MEI, opcao_pelo_mei: false, opcao_pelo_simples: false }).regime,
    "outro",
  );
});

test("nome de cidade com preposição", () => {
  assert.equal(nomeProprio("SAO JOAO DEL REI"), "Sao Joao Del Rei");
  assert.equal(nomeProprio("CONCEICAO DO PARA"), "Conceicao do Para");
});

test("busca que falha devolve null (o app pede os dados à mão)", async () => {
  const fora = /** @type {typeof fetch} */ (
    async () => {
      throw new Error("sem rede");
    }
  );
  const naoAchou = /** @type {typeof fetch} */ (async () => new Response("{}", { status: 404 }));
  const achou = /** @type {typeof fetch} */ (async () => new Response(JSON.stringify(MEI), { status: 200 }));
  assert.equal(await buscarCnpj("11222333000181", fora), null);
  assert.equal(await buscarCnpj("11222333000181", naoAchou), null);
  assert.equal((await buscarCnpj("11222333000181", achou))?.regime, "mei");
});
