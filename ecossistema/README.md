# Ecossistema Lócus

Produtos vendidos para qualquer empresa, separados do escritório: **Lócus Ponto** (primeiro) e **Lócus Nota**.
O plano completo está no documento "Plano do Ecossistema Lócus".

## Onde fica cada coisa

Cada tecnologia tem a sua pasta, sem misturar:

| Pasta                                   | Tecnologia      | O que guarda                                                  |
| --------------------------------------- | --------------- | ------------------------------------------------------------- |
| `ecossistema/supabase/migrations/`      | SQL             | Banco do Ecossistema, em migrações numeradas (nunca editadas) |
| `ecossistema/supabase/functions/`       | TypeScript      | Funções no servidor (comprovante, AFD, AEJ, emitir nota)      |
| `web/ponto/` (próxima etapa)            | HTML            | App do Lócus Ponto: `index.html`                              |
| `web/ponto/css/`                        | CSS             | Estilos do app                                                |
| `web/ponto/js/` e `web/ponto/js/telas/` | JavaScript      | Lógica, uma tela por arquivo                                  |
| `web/compartilhado/`                    | CSS, JS, fontes | Marca e componentes usados por todos os apps                  |
| `testes/banco/ecossistema.sql`          | SQL             | Testes das regras de acesso do Ecossistema                    |

## Banco

Projeto Supabase próprio ("Ecossistema Lócus"), separado do projeto do escritório: outro login, outros dados.
Ver [supabase/README.md](supabase/README.md).
