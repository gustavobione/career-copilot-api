# career-copilot — Design

> Data: 21/12/2026 · Status: aprovado
> Repositórios: `career-copilot-api` (este) e `career-copilot-web`.

## 1. Intenção

Uma ferramenta pessoal que funciona como um **olheiro de oportunidades** para uma pessoa só (o dono do app),
que é QA e dev web júnior em busca de recolocação rápida e também de freelas.

Ela:

1. **Encontra** vagas de emprego (CLT, PJ, estágio) e freelas em fontes permitidas, remove duplicadas e ranqueia por aderência.
2. **Prepara** a candidatura: escolhe o melhor CV entre as versões existentes ou gera um CV adaptado à vaga
   (sem inventar nada), carta curta ou proposta de freela, tudo com botão de copiar.
3. **Acompanha** o funil: aplicadas, etapas, ganhas e perdidas, follow-ups.
4. **Mostra dados**: quantas oportunidades aplicadas, ganhas e perdidas, conversão por etapa, por fonte e por versão de CV.
5. **Diz o que estudar**: cruza o que as vagas pedem com o perfil e ranqueia as lacunas pelo número de vagas que cada uma destravaria.
6. **Ajuda no LinkedIn**: banco de ideias, rascunhos no tom do dono e calendário semanal. Publicação sempre manual.

**Por quê:** conseguir emprego rápido gastando menos tempo por candidatura e, ao mesmo tempo, ter uma peça de
portfólio full-stack (Next.js + NestJS + IA + testes) para mostrar a recrutadores.

## 2. Objetivos, não-objetivos e anti-objetivos

**Objetivos**
- Colar uma vaga e, em menos de 1 minuto, ter: nota 0–100, o que bate, o que falta, se vale aplicar, o melhor CV e o texto para enviar.
- Um único lugar para o funil de emprego e de freela, substituindo a planilha "Tracker de Candidaturas".
- Uma tela "Hoje" que diga o que fazer agora: follow-ups vencidos, melhores vagas novas, post da semana.
- Recomendações de estudo baseadas em dados das próprias vagas coletadas.

**Não-objetivos**
- Candidatura automática, envio automático de proposta, publicação automática de post.
- Scraping com login, extensão com cookie, qualquer automação dentro de LinkedIn, Gupy, Catho, Workana etc.
- Multiusuário, login, hospedagem na nuvem dos dados reais, app mobile.
- Serviços pagos além da API de LLM configurada pelo dono.

**Anti-objetivos (falha mesmo que "funcione")**
- O CV adaptado contém experiência, número ou tecnologia que não está no perfil-mestre.
- Algum dado pessoal real aparece em um dos repositórios públicos.
- Posts e mensagens com cara de texto de IA.
- Usar a ferramenta demorar mais do que a planilha.

## 3. Restrições

- **Roda só no PC do dono.** API e web em `localhost`; banco PostgreSQL em Docker com volume local.
- **Repositórios públicos** (vitrine), com **apenas dados fictícios** (seeds e exemplos). Dados reais ficam no banco local e em
  `../private/` (fora dos dois repositórios).
- **Entrada de oportunidades só por fontes permitidas:** texto colado, URL de página pública (sem login), e-mails de alerta
  no Gmail do dono (leitura com OAuth do próprio dono), APIs/RSS públicas com termos conferidos.
- **A ferramenta prepara, o dono clica** em aplicar, enviar e publicar. O app só registra que foi feito.
- Custo zero além do LLM.
- Interface em português do Brasil; código e identificadores em inglês; commits em português no imperativo.

## 4. Abordagens consideradas

| Abordagem | Prós | Contras |
|---|---|---|
| **A. Dois repos: NestJS (API) + Next.js (web), Postgres local em Docker** ✅ escolhida | Stack pedida pelo dono e alinhada ao portfólio dele; separação clara front/back; NestJS organiza bem os módulos e os jobs agendados do olheiro | Mais estrutura inicial; tipos compartilhados precisam de geração via OpenAPI |
| B. Monorepo (Turborepo) com os dois apps | Tipos compartilhados diretos | O dono pediu dois repositórios |
| C. CLI primeiro (plano do KICKOFF original) | Mais rápido de começar | Não tem as telas de dados, pipeline e radar, que viraram o centro do produto |

Onde roda: **local** (escolhido) vs. online com login. Local evita login, nuvem e custo, e mantém dados reais na máquina.
Uma demo pública com dados fictícios pode vir no fim (M8).

## 5. Arquitetura

```
career-copilot/                 (pasta de trabalho, não é repositório)
  KICKOFF.md
  private/                      dados reais (profile.yaml, CSV antigo, tokens) — nunca versionado
  career-copilot-api/           repo público — NestJS
  career-copilot-web/           repo público — Next.js
```

```
[Next.js :3000] --REST/JSON--> [NestJS :3001] --Prisma--> [PostgreSQL :5432 (Docker)]
                                     |--> LLM (Gemini ou Claude, via interface)
                                     |--> Fontes do olheiro (Gmail, URLs públicas, APIs públicas)
                                     |--> Playwright (HTML -> PDF do CV)
```

- API escuta só em `127.0.0.1`; CORS liberado só para `http://localhost:3000`. Sem autenticação (uso local).
- Contrato via OpenAPI (`@nestjs/swagger`); a web gera um cliente tipado com `openapi-typescript` + `openapi-fetch`.
- Toda chamada de LLM fica na API. Prompts versionados em `prompts/` (um arquivo por tarefa, com versão).

### 5.1 API (`career-copilot-api`)

Stack: NestJS, Prisma, PostgreSQL 16, Zod (validação de saída do LLM), `@nestjs/schedule`, Playwright, Vitest.

| Módulo | Responsabilidade |
|---|---|
| `profile` | Perfil-mestre: identidade, alvos (cargos, contratos, modelos, cidades, faixa salarial), experiências com bullets atômicos, projetos, skills com evidência, formação, idiomas. Importa/exporta YAML (`../private/profile.yaml`). Variantes de CV (ex.: "QA PT", "Full-stack EN") = seleção e ordem de bullets do perfil + link opcional do Google Docs de origem. |
| `opportunities` | Entidade única para vaga e freela (`kind: JOB \| FREELANCE`). Texto bruto, fonte, link, empresa/cliente, contrato, modelo, local, salário/orçamento, prazo, requisitos extraídos, nota e relatório de aderência, estado no radar (`NEW, SAVED, DISMISSED, APPLIED`), hash para deduplicar. |
| `scout` | Fontes plugáveis (interface `OpportunitySource`). Coleta, normaliza, deduplica e manda para a análise. Execução manual ("buscar agora") e agendada enquanto a API estiver rodando. |
| `matching` | Extrai requisitos (skill, obrigatório/desejável, senioridade) e calcula a nota 0–100 com o perfil: o que bate, o que falta, alertas (salário abaixo do mínimo, modelo/cidade fora do alvo) e a recomendação (aplicar / talvez / pular). Escolhe a variante de CV com maior aderência. |
| `resume` | Renderiza variante ou CV adaptado em HTML de 1 coluna (amigável a ATS) e PDF via Playwright, em qualquer idioma cadastrado (começa com `pt-BR` e `en`); nunca mistura idiomas. CV adaptado: reordena e reescreve bullets do perfil para a vaga + relatório do que mudou + carta curta opcional. |
| `applications` | Candidaturas e propostas: data, plataforma, CV usado, texto enviado, etapa atual, histórico de etapas, resultado, próximo follow-up. Para freela: preço, prazo, texto da proposta. |
| `posts` | Ideias, rascunhos, calendário semanal, amostras de voz (textos reais do dono), marcação manual "publicado" + link. |
| `insights` | Funil e métricas; ranking de estudo. |
| `imports` | Importa o CSV/planilha antiga de candidaturas e o export oficial do LinkedIn. |
| `llm` | Interface `LlmProvider` com adaptadores Gemini e Claude; escolha pelo `.env`. Saídas sempre em JSON validado com Zod; se falhar a validação, uma nova tentativa e depois erro visível. |

### 5.2 Web (`career-copilot-web`)

Stack: Next.js (App Router), TypeScript, Tailwind, shadcn/ui (inclui gráficos com Recharts), Playwright para testes E2E.

| Tela | O que o dono vê e faz |
|---|---|
| **Hoje** | Follow-ups vencidos, 3–5 melhores oportunidades novas, post da semana, placar rápido da semana. |
| **Radar** | Lista de oportunidades encontradas pelo olheiro, filtros (emprego/freela, nota, fonte, contrato), salvar/descartar, "colar vaga" e "colar link", botão "buscar agora". |
| **Oportunidade** | Nota e relatório, melhor CV sugerido, gerar CV adaptado (com diff do que mudou), carta ou proposta, botões de copiar e baixar PDF, link para a vaga, botão "Apliquei" que cria a candidatura. |
| **Pipeline** | Kanban por etapa, separado em Emprego e Freela; arrastar muda a etapa e registra no histórico. |
| **Dados** | Funil (aplicadas → cada etapa → ganhas/perdidas), conversão por etapa, por fonte/plataforma e por versão de CV, ritmo semanal, tempo médio por etapa. |
| **Estudar** | Ranking de skills que faltam, com quantas vagas cada uma destravaria e em quantas aparece como obrigatória. |
| **Posts** | Ideias, rascunhos, calendário; copiar texto e marcar como publicado. |
| **Perfil** | Editar o perfil-mestre e as variantes de CV; importar/exportar YAML. |

### 5.3 Etapas do funil

- **Emprego:** `APPLIED → SCREENING → TECH_TEST → HR_INTERVIEW → TECH_INTERVIEW → OFFER → HIRED`
- **Freela:** `PROPOSAL_SENT → CONVERSATION → NEGOTIATION → WON`
- **Encerramentos (ambos):** `REJECTED`, `NO_RESPONSE` (automático após N dias sem retorno, configurável), `WITHDRAWN`.
- "Passou de etapa" = qualquer avanço registrado no histórico (`StageEvent`).

### 5.4 Regra anti-invenção (crítica, com testes)

Todo bullet do CV adaptado carrega `sourceBulletId`. Um validador determinístico (sem LLM) rejeita o resultado se:
1. algum bullet não aponta para um bullet existente do perfil;
2. o texto reescrito contém número ou percentual que não está no bullet de origem;
3. o texto cita tecnologia ou ferramenta que não está nas skills do perfil nem no bullet de origem.

O mesmo validador vale para carta, proposta e post (números e tecnologias precisam existir no perfil).

### 5.5 Ranking de estudo

Para cada skill pedida nas oportunidades dos últimos 60 dias que o perfil **não** tem:
- `frequência` = em quantas oportunidades aparece;
- `peso obrigatório` = proporção em que aparece como obrigatória;
- `destrava` = em quantas oportunidades com nota entre 50 e 79 ela é uma das lacunas (as vagas "quase");
- ordem: `destrava` primeiro, depois `frequência × (1 + peso obrigatório)`.
Também mostra as skills mais citadas nas candidaturas perdidas. A fórmula aparece na tela, para o dono entender o porquê.

### 5.6 Olheiro: fontes

| Fonte | Como | Quando |
|---|---|---|
| Texto colado | Dono cola a descrição | M2 |
| URL pública | API baixa a página pública (sem login) e extrai com LLM | M5 |
| Alertas no Gmail | OAuth do dono, escopo `gmail.readonly`, filtrado por marcador (ex.: `vagas`); extrai vagas dos alertas de LinkedIn, Gupy, Indeed etc. Exige um projeto OAuth gratuito no Google Cloud criado pelo dono | M5 |
| APIs/RSS públicas | Um adaptador por fonte, só depois de conferir os termos de uso de cada uma (candidatas: portais públicos de vagas tech e sites de vagas remotas; para freela, conferir o que Workana/99Freelas/Upwork permitem) | M5 |

Tokens do Gmail ficam no banco local, nunca no repositório.

## 6. Qualidade e entrega

- Testes com Vitest nas partes críticas: validador anti-invenção, cálculo de nota, ranking de estudo, deduplicação, transições do funil, import CSV. LLM sempre mockado nos testes unitários.
- E2E na web com Playwright no fluxo principal (colar vaga → ver nota → apliquei → aparece no pipeline).
- CI no GitHub Actions nos dois repos: lint, typecheck, testes (API com Postgres como service).
- Seeds fictícios nos dois repos para demo e testes.
- Cada repo tem `README.md` (para recrutador, em 30 segundos), `CLAUDE.md`, `.env.example`, `.gitignore`.

## 7. Marcos

| Marco | Entrega |
|---|---|
| M0 | Os dois repos, Docker com Postgres, Prisma, Next.js com shadcn, OpenAPI → cliente tipado, CI, seeds fictícios, READMEs |
| M1 | Perfil-mestre (schema, import do YAML, tela Perfil) + CV de variante em PDF — meta 04/01/2027 |
| M2 | Colar vaga → requisitos, nota, lacunas, melhor CV (Radar manual + tela Oportunidade) |
| M3 | Candidaturas, Pipeline, follow-ups, tela Hoje, import do CSV antigo |
| M4 | CV adaptado + carta + proposta de freela, com validador anti-invenção |
| M5 | Olheiro: URL pública, alertas do Gmail, APIs públicas, agendamento |
| M6 | Telas Dados e Estudar |
| M7 | Posts (ideias, rascunhos no tom do dono, calendário) |
| M8 | (opcional) Demo pública com dados fictícios |

## 8. Decisões

**Do dono:** stack Next.js + NestJS em dois repos públicos; roda só no PC; **LLM padrão = Claude (API)**, porque não usa
os dados enviados para treino (Gemini fica como adaptador alternativo, trocável no `.env`); **o CV pode sair em qualquer
idioma**, começando com `pt-BR` e `en` (28/12/2026): o perfil é escrito em português e cada idioma entra num bloco `translations`.

**Do construtor (o dono pode mudar):**

- Banco local é a fonte da verdade do perfil; o YAML em `../private/` é import/export e backup.
- As 14 versões de CV viram variantes geradas a partir do perfil-mestre; o link do Google Docs de origem fica salvo só como referência.
- Vitest nos dois repos (em vez do Jest padrão do NestJS), por consistência.
- npm como gerenciador de pacotes; Node 22 LTS no CI.
- `NO_RESPONSE` automático após 21 dias sem mudança de etapa.

## 9. Questões abertas

- Quais APIs/RSS públicas entram no M5: decidir após conferir os termos de cada uma.
- **Upload do CV em PDF (pedido do dono em 28/12/2026, para depois):** uma tela onde o dono envia o próprio PDF e os dados vão
  direto para o banco local, nunca para os repositórios. O dono revisa o resultado antes de salvar. A definir quando entrar:
  o marco, se o PDF original também fica guardado e como o texto vira perfil. Organizar o texto com o LLM exige enviá-lo à API
  do Claude; nesse caso, tirar antes nome, e-mail, telefone e documentos, e pedir a confirmação do dono.

## 10. Deixado para o construtor

Layout visual das telas, nomes de componentes, estrutura interna de pastas de cada módulo, textos dos prompts
(respeitando as regras acima), escolha de bibliotecas menores.
