# Supabase do Ecossistema

Banco do Lócus Ponto e do Lócus Nota. É **outro projeto** no Supabase, não o do escritório.

- `migrations/`: o banco inteiro, em ordem. Cada arquivo é uma mudança e nunca é editado depois de aplicado.
- `functions/`: funções no servidor (ainda vazia).

Testar antes de aplicar: `npm run test:banco` (roda os testes do escritório e do Ecossistema).

## Tabelas

| Tabela                | Guarda                                          | Quem lê                              | Quem escreve                                          |
| --------------------- | ----------------------------------------------- | ------------------------------------ | ----------------------------------------------------- |
| `perfis`              | Uma linha por login                             | A própria pessoa e quem divide conta | A própria pessoa (nome e telefone)                    |
| `contas`              | Empresa assinante (CNPJ ou CPF)                 | Membros                              | Função `criar_conta`; gestor edita o nome             |
| `conta_membros`       | Quem acessa a conta: dono, gerente, funcionário | Membros                              | Gestor (nunca cria outro dono)                        |
| `assinaturas`         | Produto, plano e situação do pagamento          | Membros                              | Só o servidor                                         |
| `ponto_configuracoes` | Formas de bater, local e raio da empresa        | Membros                              | Gestor                                                |
| `ponto_escalas`       | Jornadas (semanal ou 12x36)                     | Membros                              | Gestor                                                |
| `ponto_funcionarios`  | Funcionários, CPF e escala                      | Gestor; funcionário vê a si          | Gestor (desliga com `ativo`, não apaga)               |
| `ponto_marcacoes`     | Batidas originais com NSR e hash                | Gestor; funcionário vê as suas       | Só a função `bater_ponto`; nunca mudam                |
| `ponto_ajustes`       | Pedidos de correção                             | Gestor; funcionário vê os seus       | Funcionário pede; gestor decide pela `decidir_ajuste` |

"Gestor" = dono ou gerente da conta.

## Regras da Portaria 671 já no banco

- NSR sequencial por empresa, sem repetir nem pular, mesmo com batidas ao mesmo tempo.
- Hash SHA-256 de cada batida, encadeado com o da anterior.
- Hora do servidor, nunca a do celular.
- Batida não pode ser alterada nem apagada, nem pelo dono do banco (gatilho `ponto_marcacoes_imutavel`).
- Fora da área não bloqueia a batida: só marca `fora_da_area`.

## Criar o projeto (feito pelo Paulo)

1. No painel do Supabase, organização "Lócus": **New project**, nome `ecossistema-locus`, região São Paulo.
2. No terminal, dentro do repositório:

```bash
npx supabase login
npx supabase link --project-ref <id-do-projeto-novo> --workdir ecossistema
npx supabase db push --workdir ecossistema
```
