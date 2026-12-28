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

Requisitos: Node 22+ e Docker aberto.

```bash
npm install
npm run dev            # sobe o Postgres, aplica as migrações e inicia em http://127.0.0.1:3001
```

A API lê o arquivo `.env` sozinha. Só ao clonar o projeto pela primeira vez é preciso criá-lo, a partir do `.env.example`
(ele fica fora do Git porque vai guardar a chave da IA). Para gerar PDFs: `npx playwright install chromium`.

Para carregar o perfil de exemplo (fictício): `npm run seed`. Para substituir o perfil pelo seu:
`npm run seed -- caminho/do/perfil.yaml`.

Com a API rodando, a documentação das rotas fica em http://127.0.0.1:3001/docs.
O CV em PDF abre no navegador, por exemplo http://127.0.0.1:3001/resumes/variants/qa-pt/pdf (variante do perfil de exemplo).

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
