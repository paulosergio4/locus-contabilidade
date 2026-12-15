/**
 * Guarda o certificado A1 de uma empresa no cofre.
 *
 *   npm run guardar-certificado -- --conta <id da conta> --pfx <caminho do arquivo .pfx>
 *
 * A senha do certificado é pedida no terminal, sem aparecer na tela (ou lida de
 * CERTIFICADO_SENHA, para automação). Ela nunca vai para o histórico do terminal.
 *
 * O que o comando faz:
 *   1. abre o .pfx com a senha (se a senha estiver errada, para aqui);
 *   2. confere se o certificado é da mesma empresa (CNPJ da conta) e se está válido;
 *   3. cifra arquivo e senha com AES-256-GCM (cofre.js) e grava no banco;
 *   4. grava titular e validade em ecossistema.nota_certificados, que o app mostra.
 */
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { parsePfx } from "open-nfse";
import { abrirBanco } from "./banco.js";
import { cifrar, lerChave } from "./cofre.js";
import { perguntarSenha } from "./terminal.js";
import { cnpjDoCertificado, titularDoCertificado } from "./certificado.js";

async function principal() {
  const { values } = parseArgs({ options: { conta: { type: "string" }, pfx: { type: "string" } } });
  if (!values.conta || !values.pfx) {
    console.log("Uso: npm run guardar-certificado -- --conta <id da conta> --pfx <arquivo .pfx>");
    process.exit(1);
  }
  const chave = lerChave(process.env.LOCUS_COFRE_CHAVE);
  const banco = process.env.BANCO_URL;
  if (!banco) throw new Error("Falta a variável BANCO_URL (veja .env.exemplo).");

  const pfx = readFileSync(values.pfx);
  const senha = process.env.CERTIFICADO_SENHA ?? (await perguntarSenha("Senha do certificado: "));
  const certificado = parsePfx(pfx, senha); // lança erro se a senha estiver errada

  const repo = abrirBanco(banco);
  try {
    const conta = await repo.lerConta(values.conta);
    if (!conta) throw new Error("Conta não encontrada. Confira o id.");
    const cnpj = cnpjDoCertificado(certificado.subject);
    if (cnpj && cnpj !== conta.documento) {
      throw new Error(`Esse certificado é do CNPJ ${cnpj}, mas a conta é do ${conta.documento}.`);
    }
    if (certificado.expiresOn < new Date()) throw new Error("Esse certificado já venceu.");

    await repo.guardarCofre(values.conta, {
      cnpj: conta.documento,
      pfx_cifrado: cifrar(chave, pfx, conta.documento),
      senha_cifrada: cifrar(chave, senha, conta.documento),
      titular: titularDoCertificado(certificado.subject),
      validoAte: certificado.expiresOn,
    });
    console.log(
      `Certificado de ${conta.razao_social} guardado. Vale até ${certificado.expiresOn.toLocaleDateString("pt-BR")}.`,
    );
  } finally {
    await repo.fechar();
  }
}

principal().catch((erro) => {
  console.error(String(erro instanceof Error ? erro.message : erro));
  process.exit(1);
});
