// Explicações simples para notas recusadas (web/nota/js/erros-fiscais.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { explicarRecusa } from "../../web/nota/js/erros-fiscais.js";

test("motivos comuns da Sefaz e da prefeitura viram texto simples", () => {
  assert.match(explicarRecusa("Rejeição 778: Informado NCM inexistente").titulo, /NCM/);
  assert.match(explicarRecusa("Rejeição 204: Duplicidade de NF-e").titulo, /já tinha sido enviada/);
  assert.match(explicarRecusa("Uso Denegado: Irregularidade fiscal do destinatário").titulo, /pendência/);
  assert.match(explicarRecusa("Certificado digital vencido").titulo, /venceu/);
  assert.match(explicarRecusa("Certificado Transmissor inválido").titulo, /certificado/i);
  assert.match(explicarRecusa("CPF do tomador inválido").titulo, /CPF ou CNPJ do cliente/);
  assert.match(explicarRecusa("Código de tributação nacional inexistente").titulo, /código do serviço/);
  assert.match(explicarRecusa("Inscrição municipal do prestador não confere").titulo, /inscrição municipal/);
  assert.match(explicarRecusa("Serviço paralisado momentaneamente").titulo, /fora do ar/);
});

test("motivo desconhecido ou vazio tem resposta padrão", () => {
  assert.equal(explicarRecusa("E9999 algo novo").titulo, "A nota não foi aceita");
  assert.equal(explicarRecusa(null).titulo, "A nota não foi aceita");
});

test("leva para a tela onde se corrige", () => {
  assert.equal(explicarRecusa("Inscrição municipal inválida").rota, "conta");
  assert.equal(explicarRecusa("CNPJ do destinatário inválido").rota, "clientes");
});

test("E0718 (sem procuração) leva ao passo a passo de autorizar a Lócus", () => {
  const e = explicarRecusa("E0718: Procurador sem procuração eletrônica para o prestador");
  assert.equal(e.titulo, "Falta a autorização da Lócus na Receita");
  assert.equal(e.rota, "conta");
  assert.equal(explicarRecusa("Falta autorizar a Lócus a emitir suas notas.").rota, "conta");
});
