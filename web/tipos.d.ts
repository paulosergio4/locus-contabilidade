// Tipos usados na checagem do JavaScript (npm run tipos). Não vão para o navegador.
// Espelham as tabelas de supabase/migrations: ao mudar uma tabela, atualize aqui.

export type ClienteSupabase = import("@supabase/supabase-js").SupabaseClient;

export type Papel = "equipe" | "cliente";

export interface Perfil {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  papel: Papel;
  ativo: boolean;
  trocar_senha: boolean;
}

export interface Empresa {
  id: string;
  razao_social: string;
  nome_fantasia: string | null;
  documento: string;
  regime: "mei" | "simples" | "presumido" | "real" | "pessoa_fisica" | "outro";
  responsavel_id: string | null;
  ativo: boolean;
}

export interface Guia {
  id: string;
  empresa_id: string;
  tipo: string;
  descricao: string | null;
  competencia: string;
  valor_centavos: number;
  vencimento: string;
  linha_digitavel: string | null;
  pix_copia_cola: string | null;
  caminho: string | null;
  status: "a_pagar" | "paga" | "cancelada";
  pago_em: string | null;
  publicado_em: string;
}

export interface Documento {
  id: string;
  empresa_id: string;
  enviado_por: string | null;
  categoria: "extrato" | "nota_compra" | "nota_venda" | "folha" | "contrato" | "outro";
  descricao: string | null;
  competencia: string | null;
  caminho: string;
  nome_arquivo: string;
  tamanho_bytes: number | null;
  status: "recebido" | "em_analise" | "processado" | "recusado";
  criado_em: string;
}

export interface Entrega {
  id: string;
  empresa_id: string;
  categoria: "diagnostico" | "balancete" | "dre" | "folha" | "contrato" | "certidao" | "outro";
  titulo: string;
  competencia: string | null;
  caminho: string;
  nome_arquivo: string;
  publicado_em: string;
}

export interface Chamado {
  id: string;
  empresa_id: string;
  aberto_por: string | null;
  categoria: "admissao" | "rescisao" | "ferias" | "duvida" | "outro";
  assunto: string;
  dados: Record<string, string>;
  status: "aberto" | "em_atendimento" | "aguardando_cliente" | "resolvido";
  responsavel_id: string | null;
  criado_em: string;
  atualizado_em: string;
}

export interface Mensagem {
  id: string;
  chamado_id: string;
  autor_id: string | null;
  texto: string;
  criado_em: string;
}

export interface Prazo {
  id: string;
  empresa_id: string | null;
  titulo: string;
  vencimento: string;
  status: "pendente" | "concluido";
  responsavel_id: string | null;
  concluido_em: string | null;
}

export interface Aviso {
  id: string;
  empresa_id: string;
  titulo: string;
  corpo: string | null;
  destino: string | null;
  criado_em: string;
}

export interface ContatoSite {
  id: string;
  nome: string;
  empresa: string | null;
  telefone: string | null;
  email: string | null;
  interesse: string | null;
  mensagem: string | null;
  origem: "contato" | "diagnostico" | "simulador";
  status: "novo" | "em_contato" | "virou_cliente" | "descartado";
  criado_em: string;
}

// ---------------------------------------------------------------- Lócus Ponto
// Espelham ecossistema/supabase/migrations (esquema "ecossistema").

export interface PontoPerfil {
  id: string;
  nome: string;
  email: string;
  telefone: string | null;
  trocar_senha: boolean;
  cpf: string | null;
}

export interface PontoMembro {
  conta_id: string;
  papel: "dono" | "gerente" | "funcionario";
  contas: { razao_social: string; nome_fantasia: string | null; documento: string };
}

export interface PontoFuncionario {
  id: string;
  conta_id: string;
  usuario_id: string | null;
  nome: string;
  cpf: string;
  escala_id: string | null;
  admissao: string | null;
  ativo: boolean;
  convite_codigo: string | null;
  criado_em?: string;
}

export interface PontoEscala {
  id: string;
  conta_id: string;
  nome: string;
  tipo: "semanal" | "12x36";
  entrada: string;
  saida: string;
  intervalo_minutos: number;
  dias_semana: number[];
  inicio_ciclo: string | null;
}

export interface PontoConfiguracao {
  conta_id: string;
  permite_celular: boolean;
  exige_foto: boolean;
  permite_aparelho_fixo: boolean;
  latitude: number | null;
  longitude: number | null;
  raio_metros: number;
}

export interface PontoMarcacao {
  id: string;
  conta_id: string;
  funcionario_id: string;
  nsr: number;
  marcado_em: string;
  origem: "celular" | "aparelho_fixo";
  fora_da_area: boolean;
  distancia_metros: number | null;
  hash: string;
}

export interface PontoAjuste {
  id: string;
  funcionario_id: string;
  tipo: "incluir" | "desconsiderar";
  horario: string | null;
  motivo: string;
  situacao: "pendente" | "aprovado" | "recusado";
  criado_em: string;
  ponto_funcionarios: { nome: string } | null;
  /** Batida original que o pedido "desconsiderar" quer tirar da conta. */
  ponto_marcacoes?: { marcado_em: string } | null;
}

// ---------------------------------------------------------------- Lócus Nota
// Espelham ecossistema/supabase/migrations/20261212225627_ecossistema_nota.sql.

export interface NotaAssinatura {
  conta_id: string;
  plano: string;
  situacao: "teste" | "ativa" | "atrasada" | "cancelada";
  teste_ate: string | null;
}

// Espelha ecossistema/supabase/migrations/20261224120000_ecossistema_nota_pacotes.sql.
export interface NotaPacote {
  id: string;
  conta_id: string;
  origem: "compra" | "teste" | "cortesia";
  notas: number;
  valor_centavos: number;
  situacao: "aguardando" | "pago" | "cancelado";
  link_pagamento: string | null;
  criado_em: string;
  pago_em: string | null;
}

export interface NotaEmpresa {
  conta_id: string;
  regime: "mei" | "simples" | "outro";
  cnae: string | null;
  atividade: string | null;
  inscricao_municipal: string | null;
  inscricao_estadual: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  municipio: string | null;
  municipio_ibge: string | null;
  uf: string | null;
  email: string | null;
  telefone: string | null;
  servico_codigo: string | null;
  servico_descricao: string | null;
  vende_produto: boolean;
}

export interface NotaCliente {
  id: string;
  conta_id: string;
  documento: string | null;
  nome: string;
  email: string | null;
  telefone: string | null;
  cep: string | null;
  logradouro: string | null;
  numero: string | null;
  bairro: string | null;
  municipio: string | null;
  municipio_ibge: string | null;
  uf: string | null;
}

export interface NotaItemCadastro {
  id: string;
  conta_id: string;
  tipo: "servico" | "produto";
  descricao: string;
  valor_centavos: number | null;
  servico_codigo: string | null;
  ncm: string | null;
  unidade: string;
  ativo: boolean;
}

export interface NotaItem {
  descricao: string;
  quantidade: number;
  valor_unitario_centavos: number;
  servico_codigo?: string | null;
  ncm?: string | null;
  unidade?: string;
}

export interface NotaTomador {
  nome?: string;
  documento?: string;
  email?: string | null;
  telefone?: string | null;
}

export interface NotaEmitida {
  id: string;
  conta_id: string;
  tipo: "servico" | "produto";
  cliente_id: string | null;
  tomador: NotaTomador;
  itens: NotaItem[];
  descricao: string | null;
  valor_centavos: number;
  competencia: string;
  situacao: "na_fila" | "autorizada" | "recusada" | "cancelando" | "cancelada";
  extra: boolean;
  refeita_de: string | null;
  numero: string | null;
  chave: string | null;
  link_pdf: string | null;
  link_xml: string | null;
  motivo_recusa: string | null;
  motivo_cancelamento: string | null;
  pedida_em: string;
  autorizada_em: string | null;
}

export interface NotaGuia {
  id: string;
  conta_id: string;
  tipo: "das_mei" | "das_simples";
  competencia: string;
  valor_centavos: number;
  vencimento: string;
  codigo_barras: string | null;
  pix_copia_cola: string | null;
  link_pdf: string | null;
  situacao: "aberta" | "paga" | "vencida";
}

export interface NotaCertificado {
  conta_id: string;
  titular: string;
  valido_ate: string;
}

declare global {
  // Biblioteca do Supabase carregada como script comum (web/compartilhado/vendor/supabase.js).
  var supabase: typeof import("@supabase/supabase-js");
  // Leitor de planilhas usado pelo painel (SheetJS).
  var XLSX: any;
}
