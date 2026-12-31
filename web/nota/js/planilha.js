/**
 * Tabela de produtos e serviços: lê a planilha que a pessoa sobe (Excel .xlsx ou .csv)
 * e devolve os itens prontos para gravar em nota_itens, com o motivo de cada linha recusada.
 * Sem biblioteca: o .xlsx é um zip com XML dentro, aberto com DecompressionStream
 * (navegador e Node). As funções são puras e testadas em testes/unidade/nota-planilha.test.js.
 */

/** Mais linhas que isso numa vez só é engano (ou planilha errada). */
export const LIMITE_DE_LINHAS = 2000;

/**
 * @typedef {{ tipo: "servico" | "produto", descricao: string, valor_centavos: number | null,
 *   ncm: string | null, servico_codigo: string | null, unidade: string }} ItemDaPlanilha
 * @typedef {{ linha: number, motivo: string }} LinhaRecusada
 */

/* ------------------------------------------------------------- textos -- */

/**
 * "Preço (R$)" → "precor"; "Descrição" → "descricao".
 * @param {unknown} texto
 */
function chave(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Troca &amp; &lt; &#233; etc. pelo caractere.
 * @param {string} texto
 */
function desfazerXml(texto) {
  /** @type {Record<string, string>} */
  const nomes = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
  return texto.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (/** @type {string} */ _, /** @type {string} */ e) => {
      const nome = e.toLowerCase();
      if (nome[0] === "#")
        return String.fromCodePoint(nome[1] === "x" ? parseInt(nome.slice(2), 16) : Number(nome.slice(1)));
      return nomes[nome] ?? "";
    },
  );
}

/**
 * Preço em centavos. Aceita "R$ 1.234,56", "39,9", "39.90" e "1.500" (mil e quinhentos).
 * @param {string} texto
 * @returns {number | null} null se vazio; NaN se não der para ler
 */
export function centavosDaPlanilha(texto) {
  let t = String(texto ?? "")
    .replace(/R\$|\s/gi, "")
    .trim();
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return NaN;
  return Math.round(Number(t) * 100);
}

/**
 * "6.01", "0601", "06.01" → "06.01"; o resto → null.
 * @param {string} texto
 */
export function codigoDeServico(texto) {
  const t = String(texto ?? "").trim();
  const m = /^(\d{1,2})[.,](\d{2})$/.exec(t) ?? /^(\d{2})(\d{2})$/.exec(t);
  return m ? `${m[1].padStart(2, "0")}.${m[2]}` : null;
}

/* ----------------------------------------------------------------- CSV -- */

/**
 * Lê um CSV (separado por ; , ou tab, com aspas) em linhas de células.
 * @param {string} texto
 * @returns {string[][]}
 */
export function linhasDoCsv(texto) {
  const limpo = texto.replace(/^\uFEFF/, "");
  const primeira = limpo.split(/\r?\n/, 1)[0] ?? "";
  const conta = (/** @type {string} */ c) => primeira.split(c).length;
  const sep = [";", "\t", ","].reduce((a, b) => (conta(b) > conta(a) ? b : a), ";");
  /** @type {string[][]} */
  const linhas = [];
  let linha = [];
  let celula = "";
  let aspas = false;
  for (let i = 0; i < limpo.length; i++) {
    const c = limpo[i];
    if (aspas) {
      if (c === '"' && limpo[i + 1] === '"') ((celula += '"'), i++);
      else if (c === '"') aspas = false;
      else celula += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) (linha.push(celula), (celula = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && limpo[i + 1] === "\n") i++;
      (linha.push(celula), linhas.push(linha), (linha = []), (celula = ""));
    } else celula += c;
  }
  if (celula || linha.length) (linha.push(celula), linhas.push(linha));
  return linhas;
}

/**
 * Texto do arquivo: UTF-8; se vier com caracteres quebrados, é o CSV do Excel em
 * português (Windows-1252).
 * @param {Uint8Array} bytes
 */
export function textoDoCsv(bytes) {
  const utf8 = new TextDecoder("utf-8").decode(bytes);
  return utf8.includes("\uFFFD") ? new TextDecoder("windows-1252").decode(bytes) : utf8;
}

/* ---------------------------------------------------------------- XLSX -- */

/**
 * Arquivos de dentro de um zip (só os nomes pedidos).
 * @param {Uint8Array} zip
 * @param {(nome: string) => boolean} quero
 * @returns {Promise<Map<string, string>>} nome → texto
 */
async function abrirZip(zip, quero) {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  let fim = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (v.getUint32(i, true) === 0x06054b50) {
      fim = i;
      break;
    }
  }
  if (fim < 0) throw new Error("zip");
  const total = v.getUint16(fim + 10, true);
  let p = v.getUint32(fim + 16, true);
  /** @type {Map<string, string>} */
  const saida = new Map();
  for (let n = 0; n < total; n++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("zip");
    const metodo = v.getUint16(p + 10, true);
    const tamanho = v.getUint32(p + 20, true);
    const lenNome = v.getUint16(p + 28, true);
    const lenExtra = v.getUint16(p + 30, true);
    const lenComent = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const nome = new TextDecoder().decode(zip.subarray(p + 46, p + 46 + lenNome));
    p += 46 + lenNome + lenExtra + lenComent;
    if (!quero(nome)) continue;
    const inicio = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const dados = zip.subarray(inicio, inicio + tamanho);
    let bytes = dados;
    if (metodo === 8) {
      const fluxo = new Blob([new Uint8Array(dados)])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      bytes = new Uint8Array(await new Response(fluxo).arrayBuffer());
    } else if (metodo !== 0) throw new Error("zip");
    saida.set(nome, new TextDecoder().decode(bytes));
  }
  return saida;
}

/**
 * "B" → 1; "AA" → 26.
 * @param {string} ref
 */
function coluna(ref) {
  const letras = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
  return [...letras].reduce((n, l) => n * 26 + l.charCodeAt(0) - 64, 0) - 1;
}

/**
 * Número do Excel no jeito brasileiro: 39.9 → "39,9" (o NCM 61091000 fica igual).
 * @param {string} texto
 */
function numeroBR(texto) {
  const n = Number(texto);
  if (!Number.isFinite(n)) return texto;
  return String(Math.round(n * 1e6) / 1e6).replace(".", ",");
}

/**
 * Lê a primeira aba de um .xlsx em linhas de células.
 * @param {Uint8Array} bytes
 * @returns {Promise<string[][]>}
 */
export async function linhasDoXlsx(bytes) {
  const arquivos = await abrirZip(
    bytes,
    (n) => n === "xl/sharedStrings.xml" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n),
  );
  const abas = [...arquivos.keys()]
    .filter((n) => n.startsWith("xl/worksheets/"))
    .sort((a, b) => {
      const num = (/** @type {string} */ s) => Number(/(\d+)\.xml$/.exec(s)?.[1] ?? 0);
      return num(a) - num(b);
    });
  if (!abas.length) throw new Error("xlsx");
  const textos = [...(arquivos.get("xl/sharedStrings.xml") ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map(
    (m) => desfazerXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")),
  );
  const aba = arquivos.get(abas[0]) ?? "";
  /** @type {string[][]} */
  const linhas = [];
  for (const l of aba.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/g)) {
    const numero = Number(/\br="(\d+)"/.exec(l[1])?.[1] ?? linhas.length + 1) - 1;
    /** @type {string[]} */
    const celulas = [];
    for (const c of l[2].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = /\br="([A-Z]+)\d+"/.exec(c[1])?.[1] ?? "";
      const tipo = /\bt="(\w+)"/.exec(c[1])?.[1] ?? "n";
      const v = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? "")?.[1];
      let valor = "";
      if (tipo === "s") valor = textos[Number(v)] ?? "";
      else if (tipo === "inlineStr")
        valor = desfazerXml([...(c[2] ?? "").matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""));
      else if (v !== undefined) valor = tipo === "n" ? numeroBR(v) : desfazerXml(v);
      celulas[ref ? coluna(ref) : celulas.length] = valor;
    }
    linhas[numero] = Array.from(celulas, (x) => x ?? "");
  }
  return Array.from(linhas, (x) => x ?? []);
}

/* ------------------------------------------------------- linhas → itens -- */

/**
 * Qual coluna é o quê, pelo título.
 * @param {string[]} titulos
 */
function colunas(titulos) {
  const k = titulos.map(chave);
  /** @param {(t: string, i: number) => boolean} teste */
  const achar = (teste) => k.findIndex(teste);
  const ncm = achar((t) => t.includes("ncm"));
  const codigo = achar((t) => /(codigo.*servico|servico.*codigo|lc116|itemlc|codservico)/.test(t));
  const unidade = achar((t) => /^(un|und|unid|unidade|unidademedida|unidadedemedida)$/.test(t));
  const valor = achar((t) => /(preco|valor)/.test(t) && !t.includes("custo") && !t.includes("compra"));
  const descricao = achar(
    (t, i) => i !== codigo && /(nome|descricao|produto|servico|mercadoria|item)/.test(t) && !/codigo/.test(t),
  );
  return { ncm, codigo, unidade, valor, descricao };
}

/**
 * Transforma as linhas da planilha em itens. A primeira linha com o nome do produto
 * é a dos títulos. Linha com NCM vira produto; sem NCM vira serviço (se a planilha
 * tiver a coluna NCM, a linha sem NCM só passa se tiver o código do serviço).
 * @param {string[][]} linhas
 * @param {{ podeProduto: boolean, motivoSemProduto?: string, jaTem?: Set<string> }} opcoes
 * @returns {{ itens: ItemDaPlanilha[], recusadas: LinhaRecusada[], erro: string | null }}
 */
export function itensDaPlanilha(linhas, opcoes) {
  const inicio = linhas.findIndex((l) => colunas(l).descricao >= 0);
  if (inicio < 0)
    return {
      itens: [],
      recusadas: [],
      erro: "Não achamos a coluna com o nome. A primeira linha precisa ter os títulos: Nome, Preço e NCM.",
    };
  const col = colunas(linhas[inicio]);
  const corpo = linhas.slice(inicio + 1);
  const cheias = corpo.filter((l) => l.some((c) => String(c ?? "").trim()));
  if (cheias.length > LIMITE_DE_LINHAS)
    return {
      itens: [],
      recusadas: [],
      erro: `A planilha tem mais de ${LIMITE_DE_LINHAS} linhas. Divida em partes.`,
    };

  /** @type {ItemDaPlanilha[]} */
  const itens = [];
  /** @type {LinhaRecusada[]} */
  const recusadas = [];
  const vistos = new Set();
  corpo.forEach((l, i) => {
    const linha = inicio + i + 2;
    const pegar = (/** @type {number} */ c) => (c >= 0 ? String(l[c] ?? "").trim() : "");
    if (!l.some((c) => String(c ?? "").trim())) return;
    const recusar = (/** @type {string} */ motivo) => recusadas.push({ linha, motivo });

    const descricao = pegar(col.descricao).replace(/\s+/g, " ");
    if (descricao.length < 2) return recusar("falta o nome");
    if (descricao.length > 300) return recusar("nome com mais de 300 letras");
    const valor = centavosDaPlanilha(pegar(col.valor));
    if (Number.isNaN(valor) || (valor !== null && valor <= 0))
      return recusar(`preço "${pegar(col.valor)}" não dá para ler`);
    const ncmTexto = pegar(col.ncm).replace(/\D/g, "");
    const codigoTexto = pegar(col.codigo);
    const servico_codigo = codigoTexto ? codigoDeServico(codigoTexto) : null;
    if (codigoTexto && !servico_codigo)
      return recusar(`código do serviço "${codigoTexto}" não é assim: 06.01`);
    const produto = Boolean(ncmTexto) || (col.ncm >= 0 && !servico_codigo);
    if (produto && ncmTexto.length !== 8)
      return recusar(ncmTexto ? "o NCM tem 8 números" : "falta o NCM (8 números)");
    if (produto && !opcoes.podeProduto) return recusar(opcoes.motivoSemProduto ?? "produto não liberado");
    const unidade = (pegar(col.unidade) || "UN").toUpperCase().slice(0, 6);

    const nomeChave = `${produto ? "p" : "s"}:${chave(descricao)}`;
    if (vistos.has(nomeChave)) return recusar("repetido na planilha");
    vistos.add(nomeChave);
    itens.push({
      tipo: produto ? "produto" : "servico",
      descricao,
      valor_centavos: valor,
      ncm: produto ? ncmTexto : null,
      servico_codigo: produto ? null : servico_codigo,
      unidade,
    });
  });
  return { itens, recusadas, erro: null };
}

/**
 * Chave para achar o mesmo item já cadastrado (tipo + nome sem acento e sem espaços).
 * @param {string} tipo
 * @param {string} descricao
 */
export function chaveDoItem(tipo, descricao) {
  return `${tipo === "produto" ? "p" : "s"}:${chave(descricao)}`;
}

/**
 * Lê o arquivo escolhido (.xlsx ou .csv).
 * @param {{ name: string, arrayBuffer(): Promise<ArrayBuffer> }} arquivo
 * @returns {Promise<string[][]>}
 */
export async function lerArquivo(arquivo) {
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (zip) return linhasDoXlsx(bytes);
  if (/\.xls$/i.test(arquivo.name)) throw new Error("xls");
  return linhasDoCsv(textoDoCsv(bytes));
}

/**
 * Modelo para baixar (CSV com ; e acento certo no Excel).
 * @param {boolean} comProduto
 */
export function modeloCsv(comProduto) {
  const linhas = comProduto
    ? [
        "Nome;Preço;NCM;Unidade",
        "Camiseta branca P;39,90;61091000;UN",
        "Caneca de porcelana;25,00;69120000;UN",
      ]
    : ["Nome;Preço;Código do serviço", "Corte de cabelo;40,00;06.01", "Manicure;30,00;06.01"];
  return `\uFEFF${linhas.join("\r\n")}\r\n`;
}
