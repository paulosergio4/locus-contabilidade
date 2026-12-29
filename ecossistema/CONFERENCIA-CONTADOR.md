# Conferência do contador: atividade (CNAE) → serviço (LC 116)

O Lócus Nota sugere o código do serviço pela atividade principal da empresa (arquivo `web/nota/js/servicos.js`).
Antes de abrir para clientes, o contador responsável confere cada linha. O emissor transforma o item da
LC 116 no **código de tributação nacional** de 6 números da NFS-e (`cTribNac`) acrescentando `01` como
desdobramento. Confira também se esse código existe na lista nacional (Anexo B do leiaute da NFS-e).

| CNAE      | Atividade (CNAE)                                                                    | Item LC 116 | Código nacional | Descrição usada no app                                      | Conferido? |
| --------- | ----------------------------------------------------------------------------------- | ----------- | --------------- | ----------------------------------------------------------- | ---------- |
| 9602-5/01 | Cabeleireiros, manicure e pedicure                                                  | 06.01       | 060101          | Barbearia, cabeleireiros, manicuros, pedicuros e congêneres | [ ]        |
| 9602-5/02 | Atividades de estética e outros serviços de cuidados com a beleza                   | 06.02       | 060201          | Esteticistas, tratamento de pele, depilação e congêneres    | [ ]        |
| 6201-5/01 | Desenvolvimento de programas de computador sob encomenda                            | 01.01       | 010101          | Análise e desenvolvimento de sistemas                       | [ ]        |
| 6201-5/02 | Web design                                                                          | 01.08       | 010801          | Criação e manutenção de páginas na internet                 | [ ]        |
| 6209-1/00 | Suporte técnico, manutenção e outros serviços em TI                                 | 01.07       | 010701          | Suporte técnico em informática                              | [ ]        |
| 7020-4/00 | Atividades de consultoria em gestão empresarial                                     | 17.01       | 170101          | Assessoria ou consultoria de qualquer natureza              | [ ]        |
| 7311-4/00 | Agências de publicidade                                                             | 17.06       | 170601          | Propaganda e publicidade                                    | [ ]        |
| 7420-0/01 | Atividades de produção de fotografias, exceto aérea e submarina                     | 13.03       | 130301          | Fotografia e cinematografia                                 | [ ]        |
| 7420-0/04 | Filmagem de festas e eventos                                                        | 13.03       | 130301          | Fotografia e cinematografia                                 | [ ]        |
| 8599-6/04 | Treinamento em desenvolvimento profissional e gerencial                             | 08.02       | 080201          | Instrução, treinamento e avaliação de conhecimentos         | [ ]        |
| 8599-6/03 | Treinamento em informática                                                          | 08.02       | 080201          | Instrução, treinamento e avaliação de conhecimentos         | [ ]        |
| 9511-8/00 | Reparação e manutenção de computadores e de equipamentos periféricos                | 14.01       | 140101          | Conserto e manutenção de máquinas e equipamentos            | [ ]        |
| 9521-5/00 | Reparação e manutenção de equipamentos eletroeletrônicos de uso pessoal e doméstico | 14.01       | 140101          | Conserto e manutenção de máquinas e equipamentos            | [ ]        |
| 4520-0/01 | Serviços de manutenção e reparação mecânica de veículos automotores                 | 14.01       | 140101          | Conserto e manutenção de veículos                           | [ ]        |

## O que mais o contador confere

- As mensagens de recusa em `web/nota/js/erros-fiscais.js` (explicação simples e o que fazer).
- Para empresas do Simples (ME/EPP): a alíquota do ISS de Pompéu por serviço e o percentual do Simples,
  gravados em `ecossistema_privado.nota_empresa_tributos`. O MEI não precisa desses dois.
- Se a Prefeitura de Pompéu já emite pelo Padrão Nacional (sem isso, o MEI de lá emite pelo Emissor Nacional,
  mas a empresa do Simples depende da adesão do município).
