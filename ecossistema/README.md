# Ecossistema Lócus

Produtos vendidos para qualquer empresa, separados do escritório: **Lócus Ponto** (primeiro) e **Lócus Nota**.
O plano completo está no documento "Plano do Ecossistema Lócus".

## Onde fica cada coisa

Cada tecnologia tem a sua pasta, sem misturar:

| Pasta                                   | Tecnologia      | O que guarda                                                  |
| --------------------------------------- | --------------- | ------------------------------------------------------------- |
| `ecossistema/supabase/migrations/`      | SQL             | Banco do Ecossistema, em migrações numeradas (nunca editadas) |
| `ecossistema/supabase/functions/`       | TypeScript      | Funções no servidor (comprovante, AFD, AEJ, emitir nota)      |
| `web/ponto/`                            | HTML            | App do Lócus Ponto: `index.html`                              |
| `web/ponto/css/`                        | CSS             | Estilos do app                                                |
| `web/ponto/js/` e `web/ponto/js/telas/` | JavaScript      | Lógica, uma tela por arquivo                                  |
| `web/compartilhado/`                    | CSS, JS, fontes | Marca e componentes usados por todos os apps                  |
| `testes/banco/ecossistema.sql`          | SQL             | Testes das regras de acesso do Ecossistema                    |

## Banco

Mesmo projeto Supabase do escritório, em esquemas próprios (`ecossistema` e `ecossistema_privado`).
Ver [supabase/README.md](supabase/README.md).

## Lócus Ponto: o que já funciona

Endereço: `/ponto/` (ao lado de `/app/`). Telas em `web/ponto/js/telas/`:

| Tela         | Quem vê     | O que faz                                                                   |
| ------------ | ----------- | --------------------------------------------------------------------------- |
| `entrada.js` | Todos       | Entrar, criar acesso, cadastrar a empresa pelo CNPJ ou usar o código        |
| `bater.js`   | Funcionário | Relógio, botão de bater ponto com localização, batidas de hoje, comprovante |
| `hoje.js`    | Gestor      | Quem está trabalhando, atrasado, ausente ou de folga                        |
| `equipe.js`  | Gestor      | Funcionários com código de convite (WhatsApp), escalas e local da empresa   |
| `ajustes.js` | Todos       | Funcionário pede "esqueci de bater"; gestor aprova ou recusa                |
| `conta.js`   | Todos       | Dados, troca de empresa, teste grátis, tema e sair                          |

Contas (horas, atraso, escala do dia) ficam em `web/ponto/js/calculo.js`, testadas em
`testes/unidade/ponto-calculo.test.js`. Fotos das telas: `npm run visual:ponto`.

### Antes de abrir para clientes

1. Supabase → Project Settings → API → **Exposed schemas**: adicionar `ecossistema`.
2. Supabase → Authentication → **permitir cadastro** (hoje fechado por causa do escritório, ver decisão 0005).
   Quem se cadastra pelo Ponto ganha perfil de cliente sem empresa no escritório e não vê nada lá.
3. Próximas etapas: comprovante em PDF assinado, espelho do mês, banco de horas com os ajustes aprovados,
   AFD/AEJ, foto opcional, aparelho fixo, registro no INPI.
