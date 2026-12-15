/**
 * Guarda um certificado A1 no cofre. Dois usos:
 *
 *   Certificado da Lócus Tecnologia, que emite por procuração por todas as empresas
 *   que autorizaram (o caso normal, porque o MEI quase nunca tem certificado):
 *     npm run guardar-certificado -- --procuradora --pfx <arquivo .pfx>
 *
 *   Certificado próprio de uma empresa (quem já tem e prefere usar o dele):
 *     npm run guardar-certificado -- --conta <id da conta> --pfx <arquivo .pfx>
 *
 * A senha do certificado é pedida no terminal, sem aparecer na tela (ou lida de
 * CERTIFICADO_SENHA, para automação). Ela nunca vai para o histórico do terminal.
 *
 * O que o comando faz:
 *   1. abre o .pfx com a senha (se a senha estiver errada, para aqui);
 *   2. confere a validade e, para empresa, se o CNPJ do certificado é o da conta;
 *   3. cifra arquivo e senha com AES-256-GCM (cofre.js) e grava no banco.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parsePfx } from "open-nfse";
import { abrirBanco } from "./banco.js";
import { cifrar, lerChave } from "./cofre.js";
import { perguntarSenha } from "./terminal.js";
import { cnpjDoCertificado, documentoDoCertificado, titularDoCertificado } from "./certificado.js";

const USO = `Uso:
  npm run guardar-certificado -- --procuradora --pfx <arquivo .pfx>
  npm run guardar-certificado -- --conta <id da conta> --pfx <arquivo .pfx>`;

async function principal() {
  const { values } = parseArgs({
    options: { conta: { type: "string" }, pfx: { type: "string" }, procuradora: { type: "boolean" } },
  });
  if (!values.pfx || values.procuradora === Boolean(values.conta)) {
    console.log(USO);
    process.exit(1);
  }
  const chave = lerChave(process.env.LOCUS_COFRE_CHAVE);
  const banco = process.env.BANCO_URL;
  if (!banco) throw new Error("Falta a variável BANCO_URL (veja .env.exemplo).");

  const pfx = readFileSync(values.pfx);
  const senha = process.env.CERTIFICADO_SENHA ?? (await perguntarSenha("Senha do certificado: "));
  const certificado = parsePfx(pfx, senha); // lança erro se a senha estiver errada
  if (certificado.expiresOn < new Date()) throw new Error("Esse certificado já venceu.");
  const titular = titularDoCertificado(certificado.subject);
  const validade = certificado.expiresOn.toLocaleDateString("pt-BR");

  const repo = abrirBanco(banco);
  try {
    if (values.procuradora) {
      const documento = documentoDoCertificado(certificado.subject);
      if (!documento)
        throw new Error("Não achei o CPF ou CNPJ dentro do certificado. Ele é e-CPF ou e-CNPJ A1?");
      await repo.guardarCofreProcuradora({
        documento,
        titular,
        validoAte: certificado.expiresOn,
        pfx_cifrado: cifrar(chave, pfx, documento),
        senha_cifrada: cifrar(chave, senha, documento),
      });
      console.log(`Certificado da procuradora (${titular}) guardado. Vale até ${validade}.`);
      console.log(`Os clientes devem autorizar o documento ${documento} na Receita.`);
      return;
    }

    const contaId = /** @type {string} */ (values.conta);
    const conta = await repo.lerConta(contaId);
    if (!conta) throw new Error("Conta não encontrada. Confira o id.");
    const cnpj = cnpjDoCertificado(certificado.subject);
    if (cnpj && cnpj !== conta.documento) {
      throw new Error(`Esse certificado é do CNPJ ${cnpj}, mas a conta é do ${conta.documento}.`);
    }
    await repo.guardarCofre(contaId, {
      cnpj: conta.documento,
      pfx_cifrado: cifrar(chave, pfx, conta.documento),
      senha_cifrada: cifrar(chave, senha, conta.documento),
      titular,
      validoAte: certificado.expiresOn,
    });
    console.log(`Certificado de ${conta.razao_social} guardado. Vale até ${validade}.`);
  } finally {
    await repo.fechar();
  }
}

principal().catch((erro) => {
  console.error(String(erro instanceof Error ? erro.message : erro));
  process.exit(1);
});
