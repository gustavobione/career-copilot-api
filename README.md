# career-copilot · API

> Um "olheiro" pessoal de vagas e freelas: encontra oportunidades em fontes permitidas, dá nota de aderência,
> escolhe ou adapta o CV **sem inventar nada**, acompanha o funil e mostra o que estudar para conseguir mais vagas.

🚧 **Em construção** — hoje é o esqueleto da arquitetura. Acompanhe o [roadmap](#roadmap).

Front-end: [career-copilot-web](https://github.com/gustavobione/career-copilot-web)

## Arquitetura

```
[Next.js :3000] --REST/JSON--> [NestJS :3001] --Prisma--> [PostgreSQL :5432 (Docker)]
                                     |--> LLM (Claude)
                                     |--> Fontes do olheiro (alertas no Gmail, páginas e APIs públicas)
                                     |--> Playwright (HTML -> PDF do CV)
```

| Módulo | Para quê |
|---|---|
| `profile` | Perfil-mestre (fonte única da verdade da carreira) e variantes de CV |
| `resume` | CV em HTML/PDF, amigável a ATS; CV adaptado para a vaga |
| `opportunities` | Vagas de emprego e freelas |
| `scout` | O olheiro: coleta, deduplica e analisa oportunidades |
| `matching` | Nota de aderência 0–100, lacunas e recomendação |
| `applications` | Candidaturas, propostas, etapas e follow-ups |
| `insights` | Funil, conversão e ranking do que estudar |
| `posts` | Ideias e rascunhos para o LinkedIn (publicação manual) |
| `imports` | Importa planilha antiga e export oficial do LinkedIn |
| `llm` | Acesso ao modelo de linguagem |

## Princípios

- **Roda só no seu PC.** Dados reais nunca vão para o repositório nem para a nuvem; aqui só há dados fictícios.
- **Nada automático em sites de terceiros.** Sem bot, sem scraping com login, sem candidatura ou post automático: a ferramenta prepara, a pessoa clica.
- **Não inventa.** Todo bullet do CV adaptado aponta para um fato do perfil-mestre, e um validador barra números ou tecnologias que não existem nele.

## Rodando local

Requisitos: Node 22+, Docker.

```bash
npm install
cp .env.example .env
npm run db:up          # Postgres em 127.0.0.1:5432
npm run db:migrate     # cria as tabelas
npm run db:generate    # gera o cliente Prisma (src/generated, não versionado)
npx playwright install chromium
npm run start:dev      # http://127.0.0.1:3001
```

Testes: `npm test` (unitários) e `npm run test:e2e`.

## Roadmap

- [x] Esqueleto da arquitetura
- [ ] M0 — Fundação (CI, health, formato de erro, seeds fictícios)
- [ ] M1 — Perfil-mestre + CV em PDF
- [ ] M2 — Colar vaga → nota de aderência e lacunas
- [ ] M3 — Candidaturas, pipeline e follow-ups
- [ ] M4 — CV adaptado, carta e proposta de freela (anti-invenção)
- [ ] M5 — Olheiro: alertas do Gmail, páginas e APIs públicas
- [ ] M6 — Dados e "o que estudar"
- [ ] M7 — Posts do LinkedIn
- [ ] M8 — Demo pública com dados fictícios

Design completo: [docs/superpowers/specs](docs/superpowers/specs/2026-12-21-career-copilot-design.md).
