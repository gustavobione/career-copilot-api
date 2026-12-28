# career-copilot · API

[![CI](https://github.com/gustavobione/career-copilot-api/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gustavobione/career-copilot-api/actions/workflows/ci.yml)

Estou construindo esta ferramenta para organizar a minha busca por vagas e freelas.
Hoje ela guarda o meu perfil profissional e gera o CV em PDF a partir dele.
O plano é que ela também compare vagas com o perfil e acompanhe as candidaturas.

Front-end: [career-copilot-web](https://github.com/gustavobione/career-copilot-web) (as telas de Perfil e CVs estão prontas; as outras ainda estão em construção)

## O que já funciona

- Perfil-mestre no Postgres, com importação e exportação em YAML. A validação é estrita: campo desconhecido ou referência quebrada dá erro.
- Variantes de CV em HTML e PDF, em uma coluna, para o ATS conseguir ler.
- CV em `pt-BR` e `en`, com a estrutura pronta para outros idiomas. Se falta uma tradução, a API avisa qual é, sem misturar idiomas (o nome de empresa, projeto, instituição ou skill e a localização podem ficar no original).
- Rotas documentadas no Swagger.
- Testes unitários e de ponta a ponta, com Postgres e Chromium de verdade.

## Arquitetura

```
[Web: Next.js :3000] --REST--> [API: NestJS :3001] --Prisma--> [PostgreSQL 16 no Docker]
                                        |
                                        +--> Playwright: HTML -> PDF do CV
                                        +--> (planejado) Claude e fontes de vagas
```

## Como rodar

Precisa do Node LTS (22.22.3+, 24.15+ ou 26) e do Docker aberto.

```bash
npm install
cp .env.example .env              # só na primeira vez que clonar
npx playwright install chromium   # navegador que gera o PDF
npm run dev                       # sobe o Postgres, aplica as migrações e inicia a API
```

Com a API rodando, em outro terminal:

```bash
npm run seed                      # carrega um perfil de exemplo, fictício
```

- Documentação das rotas: http://127.0.0.1:3001/docs
- CV de exemplo em PDF: http://127.0.0.1:3001/resumes/variants/qa-pt/pdf

`npm run seed` não substitui um perfil que já existe. Para trocar pelo seu: `npm run seed -- caminho/do/perfil.yaml`.

Testes: `npm test` (unitários) e `npm run test:e2e` (precisam do Postgres no ar: `npm run db:up`).

## Decisões

- **Roda só no meu computador.** A API escuta em `127.0.0.1`, o banco é local e o repositório só tem dados fictícios.
- **Nada de inventar.** Uma variante de CV escolhe e ordena itens que já estão no perfil. Quando o app passar a adaptar textos com IA (M4), um validador vai barrar número ou tecnologia que não esteja lá.
- **Sem automação em sites de terceiros.** Nada de bot, scraping com login ou candidatura automática. A ferramenta prepara, e quem clica sou eu.

## Roadmap

- [x] M0: base da API (banco, formato de erro, dados fictícios e CI)
- [ ] M1: perfil-mestre e CV em PDF (em andamento: as telas de Perfil e CVs já estão prontas)
- [ ] M2: colar uma vaga e ver nota de aderência e lacunas
- [ ] M3: candidaturas, funil e follow-ups
- [ ] M4: CV adaptado, carta e proposta de freela
- [ ] M5: busca de vagas em alertas do Gmail, páginas e APIs públicas
- [ ] M6: dados e o que estudar
- [ ] M7: rascunhos de posts para o LinkedIn
- [ ] M8: demo pública com dados fictícios

O design completo está em [docs/superpowers/specs](docs/superpowers/specs/2026-12-21-career-copilot-design.md).
