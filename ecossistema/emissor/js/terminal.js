/**
 * Ajudas para os comandos de terminal do emissor.
 */

/**
 * Pergunta a senha sem mostrar o que é digitado.
 * @param {string} pergunta
 * @returns {Promise<string>}
 */
export function perguntarSenha(pergunta) {
  return new Promise((resolver, rejeitar) => {
    const entrada = process.stdin;
    if (!entrada.isTTY) {
      rejeitar(new Error("Sem terminal para digitar a senha. Use a variável CERTIFICADO_SENHA."));
      return;
    }
    process.stdout.write(pergunta);
    entrada.setRawMode(true);
    entrada.resume();
    entrada.setEncoding("utf8");
    let senha = "";
    /** @param {string} tecla */
    const aoDigitar = (tecla) => {
      for (const c of tecla) {
        if (c === "\r" || c === "\n") {
          entrada.setRawMode(false);
          entrada.pause();
          entrada.off("data", aoDigitar);
          process.stdout.write("\n");
          resolver(senha);
          return;
        }
        if (c === "\u0003") process.exit(1); // Ctrl+C
        if (c === "\u007f" || c === "\b") senha = senha.slice(0, -1);
        else senha += c;
      }
    };
    entrada.on("data", aoDigitar);
  });
}
