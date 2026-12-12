# 0006 · Ecossistema em esquemas separados no Supabase do escritório

**Data:** 12/12/2026 · **Situação:** aceita

## Decisão

O Lócus Ponto e o Lócus Nota ficam neste mesmo repositório e no mesmo projeto Supabase do escritório, mas em
esquemas próprios (`ecossistema` e `ecossistema_privado`), com migrações em `ecossistema/supabase/`. Os dois
produtos dividem login e cobrança. A ideia inicial era um projeto separado; o plano grátis do Supabase só permite
2 projetos ativos, então o Paulo escolheu usar o projeto `locus-contabilidade` (12/12/2026).
Cada tecnologia fica na sua pasta (SQL, CSS, JavaScript, TypeScript).

## Por quê

- São vendidos a empresas que não são clientes do escritório: os dados não se misturam.
- O ponto guarda foto do rosto e localização (dados sensíveis na LGPD).
- Quando houver plano Pro, dá para mover para um projeto próprio sem reescrever nada.
- No mesmo repositório, os apps reaproveitam a marca e os componentes de `web/compartilhado/`.
