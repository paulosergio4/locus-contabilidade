# 0006 · Ecossistema num projeto Supabase separado

**Data:** 12/12/2026 · **Situação:** aceita

## Decisão

O Lócus Ponto e o Lócus Nota ficam neste mesmo repositório, mas usam um projeto Supabase próprio, o
"Ecossistema Lócus", com migrações em `ecossistema/supabase/`. Os dois produtos dividem login e cobrança.
Cada tecnologia fica na sua pasta (SQL, CSS, JavaScript, TypeScript).

## Por quê

- São vendidos a empresas que não são clientes do escritório: os dados não se misturam.
- O ponto guarda foto do rosto e localização (dados sensíveis na LGPD).
- O plano grátis do escritório não fica pesado com o uso dos produtos.
- No mesmo repositório, os apps reaproveitam a marca e os componentes de `web/compartilhado/`.
