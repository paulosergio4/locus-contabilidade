/**
 * Teste de ponta a ponta, sem banco: monta uma nota de serviço igual às do app, emite,
 * gera o PDF (DANFSe) e, se pedido, cancela. Os arquivos ficam na pasta saida-teste/.
 *
 * Com o cliente falso da biblioteca (sem certificado, sem internet):
 *   npm run testar -- --falso
 *
 * Na produção restrita do governo (precisa de certificado A1 e CNPJ habilitado):
 *   npm run testar -- --pfx C:\caminho\certificado.pfx --municipio 3152006 --servico 17.01 [--regime mei] [--cancelar]
 *
 * A produção restrita é o ambiente de testes oficial: as notas não valem nada e não
 * geram imposto. A senha do certificado é pedida no terminal sem aparecer (ou CERTIFICADO_SENHA).
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  Ambiente,
  createInMemoryDpsCounter,
  createInMemoryRetryStore,
  JustificativaCancelamento,
  NfseClient,
  parsePfx,
} from "open-nfse";
import { NfseClientFake } from "open-nfse/testing";
import { cnpjDoCertificado } from "./certificado.js";
import { montarEmissao } from "./montar-nota.js";
import { perguntarSenha } from "./terminal.js";

const { values } = parseArgs({
  options: {
    falso: { type: "boolean", default: false },
    pfx: { type: "string" },
    municipio: { type: "string", default: "3152006" }, // Pompéu (MG)
    servico: { type: "string", default: "17.01" },
    regime: { type: "string", default: "mei" },
    cancelar: { type: "boolean", default: false },
  },
});

/** @type {import("./clientes.js").ClienteNfse} */
let cliente;
let cnpj = "11222333000181"; // CNPJ de exemplo, só para o modo falso
if (values.falso) {
  cliente = /** @type {any} */ (new NfseClientFake({ layout: "nt009" }));
} else {
  if (!values.pfx) throw new Error("Informe --pfx com o certificado A1, ou use --falso.");
  const pfx = readFileSync(values.pfx);
  const senha = process.env.CERTIFICADO_SENHA ?? (await perguntarSenha("Senha do certificado: "));
  const dados = parsePfx(pfx, senha);
  cnpj = cnpjDoCertificado(dados.subject) ?? "";
  if (!cnpj) throw new Error("Não achei o CNPJ dentro do certificado. Ele é um e-CNPJ A1?");
  cliente = new NfseClient({
    layout: "nt009", // a produção restrita só aceita o leiaute 1.02
    ambiente: Ambiente.ProducaoRestrita,
    certificado: { pfx, password: senha },
    // Número alto e diferente a cada teste, para não repetir DPS de testes anteriores.
    dpsCounter: createInMemoryDpsCounter(Math.floor(Date.now() / 1000)),
    retryStore: createInMemoryRetryStore(),
  });
}

const empresa = {
  documento: cnpj,
  razao_social: "Empresa de teste",
  regime: /** @type {"mei" | "simples"} */ (values.regime === "simples" ? "simples" : "mei"),
  municipio_ibge: values.municipio ?? null,
  inscricao_municipal: null,
  servico_codigo: values.servico ?? null,
  email: null,
  telefone: null,
};
const nota = {
  id: "teste",
  tipo: /** @type {"servico"} */ ("servico"),
  tomador: { nome: "Cliente de teste", documento: "11444777000161" },
  itens: [{ descricao: "Serviço de teste do Lócus Nota", quantidade: 1, valor_unitario_centavos: 1000 }],
  descricao: null,
  valor_centavos: 1000,
  competencia: new Date().toISOString().slice(0, 10),
};

const params = montarEmissao(empresa, nota, { aliquotaIss: 2, percentualSimples: 6 });
console.log("Enviando a nota de teste...");
const r = /** @type {import("open-nfse").EmitirResult} */ (
  /** @type {unknown} */ (await cliente.emitir(/** @type {any} */ (params)))
);
if (r.status !== "ok") {
  console.log("Ficou pendente (rede ou governo instável):", String(r.error));
  process.exit(1);
}
mkdirSync("saida-teste", { recursive: true });
writeFileSync("saida-teste/nota.xml", r.nfse.xmlNfse);
writeFileSync("saida-teste/nota.pdf", await cliente.gerarDanfse(r.nfse.nfse));
console.log(`Autorizada. Chave: ${r.nfse.chaveAcesso}`);
console.log("PDF e XML em saida-teste/.");

if (values.cancelar) {
  const c = await cliente.cancelar({
    chaveAcesso: r.nfse.chaveAcesso,
    autor: { CNPJ: cnpj },
    cMotivo: JustificativaCancelamento.Outros,
    xMotivo: "Nota de teste do Lócus Nota",
  });
  if (c.status === "ok") {
    writeFileSync(
      "saida-teste/nota-cancelada.pdf",
      await cliente.gerarDanfse(r.nfse.nfse, { situacao: "cancelada" }),
    );
    console.log("Cancelada. PDF com a tarja em saida-teste/nota-cancelada.pdf.");
  } else {
    console.log("Cancelamento pendente:", String(c.error));
  }
}
await cliente.close();
