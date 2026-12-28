@AGENTS.md

# career-copilot-api — regras do projeto

- Spec: `docs/superpowers/specs/2026-12-21-career-copilot-design.md`. Plano atual: `docs/superpowers/plans/`.
- Roda só local: API em `127.0.0.1:3001`, CORS só `http://localhost:3000` e `http://127.0.0.1:3000` (porta em `WEB_PORT`), mudanças pedidas por outra origem recebem 403, Postgres do `docker-compose.yml`. Sem telemetria nem serviço de nuvem.
- Repo PÚBLICO: só dados fictícios (`examples/`). Dados reais ficam em `../private/`. Rodar `git status` antes de cada commit.
- Nunca inventar experiência, número ou tecnologia em CV, carta, proposta ou post. Faculdade não é experiência profissional.
- Nada automático em sites de terceiros (sem bot, scraping logado, candidatura ou post automático).
- LLM só aqui na API, pelo Claude Code do PC com o plano do dono (nunca chave de API nem SDK), prompts versionados em `prompts/`, saída validada com Zod.
- Código em inglês, interface e textos em português do Brasil.
- Commits pequenos, só título, em português, prefixo `feat:`/`fix:`/`docs:`/`chore:`/`ci:`/`test:`. Push só com o ok do dono.
- Prisma 7: config em `prisma.config.ts`, cliente gerado em `src/generated/prisma` (não versionado; `npm run db:generate`).
