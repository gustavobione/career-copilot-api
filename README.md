# career-copilot · API

[![CI](https://github.com/gustavobione/career-copilot-api/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/gustavobione/career-copilot-api/actions/workflows/ci.yml)

Estou construindo esta ferramenta para organizar a minha busca por vagas e freelas.
Hoje ela lê os CVs que eu já tenho em PDF, monta o meu perfil profissional com eles e gera novos CVs em PDF.
O plano é que ela também compare vagas com o perfil e acompanhe as candidaturas.

Front-end: [career-copilot-web](https://github.com/gustavobione/career-copilot-web) (as telas de Perfil e CVs estão prontas; as outras ainda estão em construção)

## O que já funciona

- Leitura de CVs em PDF: o Claude organiza o texto em campos, e cada arquivo vira uma versão de CV.
- Revisão antes de salvar: a importação fica num rascunho, que eu confiro e completo antes de virar o perfil. Para mudar o perfil depois, o caminho é o mesmo.
- Perfil-mestre no Postgres, com importação e exportação em YAML. A validação é estrita: campo desconhecido ou referência quebrada dá erro.
- Versões de CV em HTML e PDF, em uma coluna, para o ATS conseguir ler.
- CV em `pt-BR` e `en`, com a estrutura pronta para outros idiomas. Se falta uma tradução, a API avisa qual é, sem misturar idiomas (o nome de empresa, projeto, instituição ou skill e a localização podem ficar no original).
- Rotas documentadas no Swagger.
- Testes unitários e de ponta a ponta, com Postgres e Chromium de verdade. No lugar do Claude entra um programa de mentira.

## Arquitetura

```
[Web: Next.js :3000] --REST--> [API: NestJS :3001] --Prisma--> [PostgreSQL 16 no Docker]
                                        |
                                        +--> Playwright: HTML -> PDF do CV
                                        +--> Claude Code deste PC: organiza o texto dos CVs
                                        +--> (planejado) fontes de vagas
```

## Como rodar

Precisa do Node LTS (22.22.3+, 24.15+ ou 26) e do Docker aberto.
Para importar CVs, precisa também do Claude Code instalado (o programa ou a extensão do VS Code), conectado com um plano do Claude. O resto funciona sem ele.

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

## O que sai do computador

O texto dos meus CVs e do meu perfil só sai daqui quando eu importo um CV.

- O PDF não sai do computador e não é guardado. Só o texto dele vai ao Claude, pelo Claude Code instalado aqui, no meu plano e nunca com chave de API.
- Antes disso, o que a API reconhece como nome, e-mail, telefone, documentos, endereço, cidade e links vira marca, como `[EMAIL_1]`. Eu vejo o texto, posso editar e mandar ocultar mais. O resto, como empresas e cargos, vai como está.
- O que eu mando ocultar é guardado quando envio o CV, só no banco local. Vale para todas as importações seguintes e pode ser tirado da lista na tela de importação.
- Num CV em inglês pode haver um segundo envio, para ligar cada texto ao par em português: vão os textos em inglês que ficaram sem par e os em português que podem ser o par, com as mesmas marcas.
- Os textos e as datas que voltam são conferidos com o texto do CV. O que não está lá fica marcado para eu conferir. O tipo de contrato, a categoria de cada skill, o tipo e a situação de cada curso e o emprego atual são leitura do Claude, sem essa marca: também confiro na revisão.

Se já existe um perfil, os CVs novos se juntam a ele, ou à revisão que estiver em andamento, a não ser que eu escolha começar do zero. O que já está preenchido não é trocado: um item em português que reescrevi continua lá, e a redação do PDF entra como outro item. Só a versão de CV muda: um arquivo com o mesmo nome, enviado de novo na mesma revisão, refaz a versão dele; depois de salvar o perfil, cria outra.

## Decisões

- **Roda só no meu computador.** A API escuta em `127.0.0.1`, o banco é local e o repositório só tem dados fictícios.
- **Nada de inventar.** Na importação, o Claude copia o que está no CV, e o app marca o texto ou a data que não achar lá. Uma versão de CV escolhe e ordena itens que já estão no perfil. Quando o app passar a adaptar textos com IA (M4), um validador vai barrar número ou tecnologia que não esteja lá.
- **Sem automação em sites de terceiros.** Nada de bot, scraping com login ou candidatura automática. A ferramenta prepara, e quem clica sou eu.

## Roadmap

- [x] M0: base da API (banco, formato de erro, dados fictícios e CI)
- [x] M1: perfil-mestre e CV em PDF
- [ ] M2: colar uma vaga e ver nota de aderência e lacunas
- [ ] M3: candidaturas, funil e follow-ups
- [ ] M4: CV adaptado, carta e proposta de freela
- [ ] M5: busca de vagas em alertas do Gmail, páginas e APIs públicas
- [ ] M6: dados e o que estudar
- [ ] M7: rascunhos de posts para o LinkedIn
- [ ] M8: demo pública com dados fictícios

O design completo está em [docs/superpowers/specs](docs/superpowers/specs/2026-12-21-career-copilot-design.md).
