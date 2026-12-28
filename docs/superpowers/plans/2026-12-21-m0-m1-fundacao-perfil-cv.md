# M0 + M1 — Fundação, perfil-mestre e CV em PDF — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Os dois repositórios rodando localmente com CI, o perfil-mestre salvo no Postgres (importado/exportado em YAML) e o PDF de cada variante de CV gerado pela API e aberto pela web.

**Architecture:** `career-copilot-api` (NestJS) guarda o perfil como um documento JSONB validado por Zod (uma linha só), expõe REST + OpenAPI e renderiza o CV em HTML → PDF com Playwright. `career-copilot-web` (Next.js App Router) consome a API por um cliente tipado gerado do OpenAPI. Postgres roda em Docker, só em `127.0.0.1`.

**Tech Stack:** Node 22+ (local 25), npm, NestJS (última estável), Prisma (última estável), PostgreSQL 16, Zod 4, `yaml`, Playwright, Vitest + `unplugin-swc`, supertest; Next.js (última estável), Tailwind, shadcn/ui, `openapi-typescript` + `openapi-fetch`, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-21-career-copilot-design.md` (neste repo). Ler antes de começar.

**Execução:** subagent-driven (um implementador e um revisor por tarefa), escolhido pelo dono.

> **Estado em 21/12/2026 — esqueleto já criado e enviado.** Não gerar os projetos de novo; as tarefas partem daqui.
> - **API:** NestJS **12** (ESM, imports relativos terminam em `.js`), já com **Vitest 4** (`vitest.config.ts`, `vitest.config.e2e.ts`) — não precisa de `unplugin-swc` nem remover Jest. Lint com **oxlint** (não ESLint). Módulos vazios gerados com `nest g`: profile, resume, opportunities, scout, applications, posts, insights, imports (controller + service) e prisma, matching, llm (service). `AppController`/`AppService` de exemplo ainda existem (a Task 1 os troca por `/health`). Validação pode usar `StandardSchemaValidationPipe` com Zod (ver `AGENTS.md`). `main.ts` já escuta em `127.0.0.1:3001` com CORS para `localhost:3000`.
> - **Prisma 7.10:** `prisma.config.ts` (lê `.env` via `dotenv`), generator `prisma-client` com saída em `src/generated/prisma` (ESM, não versionado), `@prisma/adapter-pg` + `pg` instalados. Schema ainda sem models (a Task 2 cria `Profile`). `docker-compose.yml` e `docker/init-test-db.sql` prontos; scripts `db:up`, `db:down`, `db:migrate`, `db:deploy`, `db:generate`, `typecheck`. Dependências de M1 já instaladas: `@nestjs/config`, `@nestjs/swagger`, `@nestjs/schedule`, `zod` 4, `yaml`, `playwright` (Chromium baixado), `tsx`.
> - **Rodar local (27/12):** `npm i` + `npm run dev` nos dois repos. Na API, `postinstall` gera o cliente Prisma e `predev` sobe o Docker e aplica migrações. O `.env` é lido por `main.ts` e pelo Next.js, existe nos dois repos e fica fora do Git; nunca pedir ao dono para copiar arquivo de ambiente. O CI (Task 7) deve subir o servidor compilado e chamar `/health`.
> - **Idiomas (28/12, pedido do dono):** o CV pode sair em qualquer idioma; os primeiros são `pt-BR` e `en`. Isto vale no lugar de todo campo `*En` e de `'pt' | 'en'` citados abaixo. Os campos do perfil ficam em português e cada objeto traduzível aceita `translations: { en: { text: ... } }`. A lista de idiomas está em `src/profile/languages.ts` e os rótulos do CV em `src/resume/resume-i18n.ts`. Idioma novo = 1 código + 1 bloco de rótulos + as traduções no perfil. Tradução faltando → `TRANSLATION_MISSING`, exceto nome de skill, que usa o original.
> - **Regras do perfil acrescentadas (28/12):** campo desconhecido dá erro; bullet ou skill repetidos na variante e skill repetida no perfil dão erro; `end: null` na formação só com `EM_ANDAMENTO`; links só `http`/`https`. `npm run seed` sem caminho não substitui um perfil existente.
> - **Web:** Next.js **16.5** com `cacheComponents` (hooks de URL e `params` precisam de `<Suspense>`; ler `node_modules/next/dist/docs/` antes de codar), Tailwind 4, shadcn/ui no estilo **Base UI** (prop `render`, não `asChild`), Vitest **5** + Testing Library + jsdom configurados, `openapi-fetch`/`openapi-typescript` instalados, script `api:types`. Maquete navegável: barra lateral (`src/components/app-sidebar.tsx`, itens em `src/lib/nav.ts`) e telas placeholder `/` (Hoje), `/radar`, `/oportunidades/[id]`, `/pipeline`, `/dados`, `/estudar`, `/posts`, `/perfil`, `/cvs` com `<ComingSoon>`. Portanto, na Task 8, `/` **não** redireciona para `/perfil`: é a tela Hoje; a Task 8 só adiciona o teste do layout e o CI. As Tasks 10 e 11 substituem os placeholders de `/perfil` e `/cvs`.

## Global Constraints

- Tudo roda só no PC: API em `127.0.0.1:3001`, web em `localhost:3000`, Postgres em `127.0.0.1:5432`. CORS só para `http://localhost:3000`. Sem autenticação.
- Repos **públicos**: só dados fictícios versionados. Dados reais ficam em `../private/` (fora dos repos). Rodar `git status` antes de cada commit e conferir.
- Interface em português do Brasil; código e identificadores em inglês.
- Commits pequenos, **só título**, em português, com prefixo `feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `test:`. Sem corpo.
- **`git push` só depois do ok do dono.** Os remotes `origin` já existem (`gustavobione/career-copilot-api` e `gustavobione/career-copilot-web`).
- Custo zero: nenhum serviço pago neste plano (LLM só entra no M2).
- Formato de erro da API (todas as rotas):
  `{ "error": { "code": "VALIDATION_ERROR" | "YAML_PARSE_ERROR" | "NOT_FOUND" | "TRANSLATION_MISSING" | "INTERNAL", "message": string, "issues"?: { "path": string, "message": string }[] } }`

## Review Focus

1. **YAML com erro de sintaxe** (não de schema) no import → 400 `YAML_PARSE_ERROR` com a linha do erro, nunca 500. *(Task 4)*
2. **Variante em inglês com bullet sem `textEn`** → 422 `TRANSLATION_MISSING` listando os ids dos bullets, nunca um CV com PT e EN misturados. *(Task 5)*
3. **Texto com `<`, `>`, `&`, aspas** (ex.: `C# & .NET <API>`) → escapado no HTML/PDF. *(Task 5)*
4. **API desligada** quando a web abre uma página → mensagem "A API não está rodando. Inicie com `npm run start:dev` no career-copilot-api." em vez de tela de erro. *(Task 10)*
5. **Nenhum perfil ainda** (`GET /profile` → 404) → a web mostra o estado vazio com o import de YAML. *(Task 10)*

---

## Estrutura de arquivos

**career-copilot-api**
```
docker-compose.yml               Postgres 16 + script que cria career_copilot_test
docker/init-test-db.sql
prisma/schema.prisma             model Profile
src/main.ts                      bootstrap, CORS, Swagger em /docs, listen 127.0.0.1:3001
src/app.module.ts
src/health/health.controller.ts  GET /health
src/common/api-error.ts          ApiError + filtro global que gera o formato de erro
src/prisma/prisma.service.ts
src/profile/profile.schema.ts    Zod: ProfileSchema e tipos
src/profile/profile.yaml.ts      parseProfileYaml / stringifyProfileYaml
src/profile/profile.service.ts
src/profile/profile.controller.ts
src/profile/profile.module.ts
src/resume/resume-html.ts        renderResumeHtml (puro)
src/resume/resume-i18n.ts        títulos e datas PT/EN
src/resume/pdf.service.ts        Playwright, navegador único
src/resume/resume.controller.ts
src/resume/resume.module.ts
scripts/seed.ts                  importa examples/profile.example.yaml
examples/profile.example.yaml    perfil FICTÍCIO ("Ana Exemplo")
test/**                          testes unitários (*.spec.ts) e e2e (*.e2e-spec.ts)
.github/workflows/ci.yml
CLAUDE.md, README.md, .env.example, .gitignore
```

**career-copilot-web**
```
src/app/layout.tsx               barra lateral: Perfil, CVs
src/app/page.tsx                 redireciona para /perfil
src/app/perfil/page.tsx
src/app/perfil/actions.ts        server actions: importProfile
src/app/cvs/page.tsx
src/lib/api/schema.d.ts          GERADO (commitado)
src/lib/api/client.ts            cliente openapi-fetch + tratamento de API fora do ar
src/components/api-offline.tsx
src/components/profile-import-form.tsx
.github/workflows/ci.yml
CLAUDE.md, README.md, .env.example
```

---

## Schema do perfil-mestre (proposta para aprovação do dono — KICKOFF passo 5)

`src/profile/profile.schema.ts` (Zod 4). Datas no formato `YYYY-MM`.

```ts
const YearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const Id = z.string().regex(/^[a-z0-9-]+$/);          // slug, ex.: "acme-qa-1"

const Bullet = z.object({
  id: Id,
  text: z.string().min(1),           // PT
  textEn: z.string().min(1).optional(),
  skills: z.array(z.string()).default([]),   // nomes que existem em skills[]
});

const Experience = z.object({
  id: Id, company: z.string(), role: z.string(), roleEn: z.string().optional(),
  contract: z.enum(['CLT', 'PJ', 'ESTAGIO', 'FREELA', 'SOCIO']).optional(),
  start: YearMonth, end: YearMonth.nullable(),          // null = atual
  context: z.string().optional(), contextEn: z.string().optional(),
  bullets: z.array(Bullet).min(1),
});

const Project = z.object({
  id: Id, name: z.string(), url: z.url().optional(),
  description: z.string(), descriptionEn: z.string().optional(),
  bullets: z.array(Bullet).default([]),
});

const Skill = z.object({
  name: z.string(),
  category: z.enum(['FRONT', 'BACK', 'DATA', 'QA', 'INFRA', 'DESIGN', 'BUSINESS', 'OTHER']),
  level: z.enum(['BASICO', 'INTERMEDIARIO', 'AVANCADO']),
  aliases: z.array(z.string()).default([]),       // ex.: "Next" para "Next.js"
});

const Education = z.object({
  id: Id, institution: z.string(), course: z.string(), courseEn: z.string().optional(),
  kind: z.enum(['GRADUACAO', 'CURSO', 'EXTENSAO']),
  start: YearMonth, end: YearMonth.nullable(),
  status: z.enum(['CONCLUIDO', 'EM_ANDAMENTO', 'TRANCADO']),
});

const Variant = z.object({
  id: Id, name: z.string(),                       // ex.: "QA PT"
  lang: z.enum(['pt', 'en']),
  headline: z.string(),                           // título no topo do CV
  summary: z.string(),                            // no idioma da variante
  bulletIds: z.array(Id).min(1),                  // ordem = ordem no CV
  skillNames: z.array(z.string()).min(1),
  sourceDocUrl: z.url().optional(),               // link do Google Docs de origem
});

export const ProfileSchema = z.object({
  identity: z.object({
    name: z.string(), location: z.string(), email: z.email(),
    phone: z.string().optional(),
    links: z.array(z.object({ label: z.string(), url: z.url() })).default([]),
  }),
  targets: z.object({
    roles: z.array(z.string()).default([]),
    contracts: z.array(z.enum(['CLT', 'PJ', 'ESTAGIO', 'FREELA'])).default([]),
    workModels: z.array(z.enum(['REMOTO', 'HIBRIDO', 'PRESENCIAL'])).default([]),
    cities: z.array(z.string()).default([]),
    salaryMin: z.number().int().positive().optional(),
    salaryTarget: z.number().int().positive().optional(),
  }),
  experiences: z.array(Experience),
  projects: z.array(Project).default([]),
  skills: z.array(Skill),
  education: z.array(Education).default([]),
  languages: z.array(z.object({ name: z.string(), level: z.string() })).default([]),
  variants: z.array(Variant).default([]),
}).superRefine(/* regras abaixo */);

export type Profile = z.infer<typeof ProfileSchema>;
```

Regras do `superRefine` (cada uma vira um `issue` com `path`):
- ids de bullets únicos em todo o perfil (experiências + projetos); ids únicos em experiences, projects, education, variants;
- todo `bullet.skills[i]` e `variant.skillNames[i]` existe em `skills[].name`;
- todo `variant.bulletIds[i]` existe;
- `end`, quando presente, não é anterior a `start`.

Armazenamento: `Profile { id Int @id @default(1); data Json; updatedAt DateTime @updatedAt }` — uma linha só, gravada com upsert. Os módulos dos próximos marcos (vagas, candidaturas) serão relacionais.

---

### Task 1: API — esqueleto NestJS, ferramentas e /health

**Files:**
- Create: projeto via `npx @nestjs/cli new . --package-manager npm --skip-git` em `career-copilot-api/`, depois remover Jest e o `app.controller`/`app.service` de exemplo
- Create: `vitest.config.ts`, `vitest.e2e.config.ts`, `src/health/health.controller.ts`, `src/common/api-error.ts`, `test/health.e2e-spec.ts`, `CLAUDE.md`, `README.md`, `.env.example`, `.gitignore`
- Modify: `src/main.ts`, `src/app.module.ts`, `package.json`

**Interfaces:**
- Produces: `class ApiError extends HttpException { constructor(status: number, code: ApiErrorCode, message: string, issues?: {path: string; message: string}[]) }`; `ApiErrorFilter` global que serializa `ApiError` no formato de erro e qualquer outro erro como 500 `{ error: { code: 'INTERNAL', message } }`; `createApp(): Promise<INestApplication>` em `src/main.ts` (exportado, usado pelos e2e).
- Scripts: `start:dev`, `build`, `lint`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`), `test:e2e` (`vitest run -c vitest.e2e.config.ts`).

- [ ] **Step 1:** Gerar o projeto, trocar Jest por Vitest com `unplugin-swc` (necessário para metadados de decorators). `vitest.config.ts` inclui `src/**/*.spec.ts`; `vitest.e2e.config.ts` inclui `test/**/*.e2e-spec.ts`, `fileParallelism: false`.
- [ ] **Step 2: Escrever o teste que falha** em `test/health.e2e-spec.ts`: `GET /health` → 200 `{ status: 'ok' }`; `GET /rota-inexistente` → 404 com `body.error.code === 'NOT_FOUND'`.
- [ ] **Step 3:** `npm run test:e2e` → FAIL.
- [ ] **Step 4:** Implementar `HealthController`, `ApiError`, `ApiErrorFilter` (o 404 do Nest vira `NOT_FOUND`), `createApp()` com CORS `http://localhost:3000`; `bootstrap()` escuta em `127.0.0.1` na porta `PORT` (padrão 3001).
- [ ] **Step 5:** `npm run test:e2e` → PASS; `npm run lint && npm run typecheck` → sem erros.
- [ ] **Step 6:** Escrever `.gitignore` (`node_modules/`, `dist/`, `.env`, `*.pdf`, `coverage/`, `private/`), `.env.example` (`PORT=3001`, `DATABASE_URL=postgresql://copilot:copilot@127.0.0.1:5432/career_copilot`, `TEST_DATABASE_URL=postgresql://copilot:copilot@127.0.0.1:5432/career_copilot_test`, `LLM_PROVIDER=claude`, `ANTHROPIC_API_KEY=`), `CLAUDE.md` (regras: Global Constraints acima + "nunca inventar experiência" + onde fica o spec) e `README.md` inicial (o que é, em 30 segundos; como rodar; link para o spec).
- [ ] **Step 7:** `git status` (conferir que nada de `private/` ou `.env`) e commits: `chore: cria projeto NestJS com Vitest` e `feat: adiciona rota de health e formato de erro`.

### Task 2: API — Postgres no Docker e Prisma

**Files:**
- Create: `docker-compose.yml`, `docker/init-test-db.sql`, `prisma/schema.prisma`, migração inicial, `src/prisma/prisma.service.ts`, `src/prisma/prisma.module.ts`, `test/setup-e2e.ts`
- Modify: `vitest.e2e.config.ts` (setupFiles), `package.json`, `README.md`

**Interfaces:**
- Produces: `PrismaService` (global, `onModuleInit` conecta, `onModuleDestroy` desconecta); model `Profile` como no schema acima; scripts `db:up` (`docker compose up -d`), `db:migrate` (`prisma migrate dev`), `db:deploy` (`prisma migrate deploy`).
- `test/setup-e2e.ts`: define `process.env.DATABASE_URL = process.env.TEST_DATABASE_URL`, roda `prisma migrate deploy` uma vez e exporta `resetDb()` que faz `TRUNCATE "Profile"`.

- [ ] **Step 1:** `docker-compose.yml`: serviço `db`, imagem `postgres:16`, `ports: ["127.0.0.1:5432:5432"]`, usuário/senha/banco `copilot`/`copilot`/`career_copilot`, volume nomeado `pgdata`, `docker/init-test-db.sql` montado em `/docker-entrypoint-initdb.d/` com `CREATE DATABASE career_copilot_test;`.
- [ ] **Step 2:** Instalar Prisma (última estável; se a versão exigir `prisma.config.ts` e driver adapter, usar `@prisma/adapter-pg` conforme a documentação dela), criar o model `Profile`, `npm run db:up && npm run db:migrate -- --name init`.
- [ ] **Step 3: Escrever o teste que falha** `test/prisma.e2e-spec.ts`: upsert de `Profile` com `id: 1` duas vezes deixa `count() === 1`.
- [ ] **Step 4:** Implementar `PrismaService`/`PrismaModule` e o setup e2e. `npm run test:e2e` → PASS.
- [ ] **Step 5:** README: seção "Rodando local" (`npm i`, `cp .env.example .env`, `npm run db:up`, `npm run db:migrate`, `npm run start:dev`). Commit: `feat: adiciona Postgres no Docker e Prisma`.

### Task 3: API — schema do perfil e exemplo fictício

**Files:**
- Create: `src/profile/profile.schema.ts`, `src/profile/profile.schema.spec.ts`, `examples/profile.example.yaml`, `src/profile/profile.yaml.ts`, `src/profile/profile.yaml.spec.ts`

**Interfaces:**
- Produces: `ProfileSchema`, `type Profile`, `type Bullet`, `type Variant` (de `profile.schema.ts`); `parseProfileYaml(text: string): Profile` que lança `ApiError(400, 'YAML_PARSE_ERROR', ...)` com `issues: [{ path: 'linha N', message }]` em erro de sintaxe e `ApiError(400, 'VALIDATION_ERROR', ...)` com um issue por problema do Zod (`path` = caminho unido por `.`, ex.: `variants.0.bulletIds.2`); `stringifyProfileYaml(p: Profile): string`.
- `examples/profile.example.yaml`: pessoa fictícia "Ana Exemplo", Recife-PE, e-mail `ana@example.com`, 2 experiências (QA e dev front), 1 projeto, ~10 skills, 1 formação, 2 idiomas, 2 variantes (`qa-pt` em pt, `front-en` em en com todos os bullets usados tendo `textEn`). Pelo menos um bullet com `&` e `<` no texto (para a Task 5).

- [ ] **Step 1: Escrever os testes que falham** em `profile.schema.spec.ts`:
  - `aceita o perfil de exemplo` — `ProfileSchema.parse(load('examples/profile.example.yaml'))` não lança;
  - `rejeita id de bullet repetido` — issue com `path` terminando no segundo bullet;
  - `rejeita variante apontando para bullet inexistente` — issue em `variants.0.bulletIds.N`;
  - `rejeita skill de bullet que não está em skills` e `rejeita skillName de variante desconhecida`;
  - `rejeita end antes de start`;
  - `aceita end null (emprego atual)`.
  E em `profile.yaml.spec.ts`: `ida e volta preserva o perfil` (`parse(stringify(p))` igual a `p`); `YAML inválido gera YAML_PARSE_ERROR com a linha`; `schema inválido gera VALIDATION_ERROR com os paths`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar o schema (exatamente o da seção "Schema do perfil-mestre"), o exemplo e as funções de YAML (pacote `yaml`; a linha vem de `error.linePos`).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commits: `feat: adiciona schema do perfil-mestre` e `feat: adiciona perfil de exemplo fictício`.

### Task 4: API — módulo de perfil (REST + Swagger + seed)

**Files:**
- Create: `src/profile/profile.service.ts`, `src/profile/profile.controller.ts`, `src/profile/profile.module.ts`, `test/profile.e2e-spec.ts`, `scripts/seed.ts`
- Modify: `src/app.module.ts`, `src/main.ts` (Swagger em `/docs`, JSON em `/docs-json`), `package.json` (script `seed`)

**Interfaces:**
- Consumes: `PrismaService`, `ProfileSchema`, `parseProfileYaml`, `stringifyProfileYaml`, `ApiError`.
- Produces (`ProfileService`): `get(): Promise<Profile>` (404 `NOT_FOUND` se não houver), `save(p: unknown): Promise<Profile>` (valida e faz upsert id 1), `importYaml(text: string): Promise<Profile>`, `exportYaml(): Promise<string>`.
- Rotas: `GET /profile` → `Profile`; `PUT /profile` (JSON) → `Profile`; `POST /profile/import` (`text/plain` ou `{ yaml: string }` — usar `{ yaml: string }`) → `Profile`; `GET /profile/export` → `text/yaml` com `Content-Disposition: attachment; filename="profile.yaml"`.
- Swagger: o schema `Profile` registrado como componente a partir de `z.toJSONSchema(ProfileSchema)` (usar o target OpenAPI 3.0 se a versão do Zod oferecer; senão draft-7), para a web gerar os tipos.

- [ ] **Step 1: Escrever os testes que falham** em `test/profile.e2e-spec.ts` (`resetDb()` antes de cada um):
  - `GET /profile sem perfil → 404 NOT_FOUND`;
  - `POST /profile/import com o exemplo → 201 e GET devolve o mesmo perfil`;
  - `importar duas vezes mantém um perfil só e o segundo vence`;
  - `POST /profile/import com "a: [1, 2" → 400 YAML_PARSE_ERROR com issues[0].path começando com "linha"` (Review Focus 1);
  - `PUT /profile com variante apontando para bullet inexistente → 400 VALIDATION_ERROR` e o perfil anterior continua salvo;
  - `GET /profile/export → content-type text/yaml e parseProfileYaml(body) igual ao salvo`;
  - `GET /docs-json contém components.schemas.Profile`.
- [ ] **Step 2:** `npm run test:e2e` → FAIL.
- [ ] **Step 3:** Implementar serviço, controller, módulo, Swagger e `scripts/seed.ts` (lê `examples/profile.example.yaml` ou o caminho passado em `argv[2]`, chama `importYaml`). Rodar com `tsx`.
- [ ] **Step 4:** `npm run test:e2e` → PASS; `npm run seed` com a API desligada popula o banco de dev.
- [ ] **Step 5:** Commit: `feat: adiciona rotas do perfil com import e export em YAML`.

### Task 5: API — CV em HTML

**Files:**
- Create: `src/resume/resume-i18n.ts`, `src/resume/resume-html.ts`, `src/resume/resume-html.spec.ts`

**Interfaces:**
- Consumes: `Profile`, `Variant`, `ApiError`.
- Produces: `renderResumeHtml(profile: Profile, variantId: string): string` — lança `ApiError(404, 'NOT_FOUND')` para variante inexistente e `ApiError(422, 'TRANSLATION_MISSING', ..., issues)` quando a variante é `en` e falta tradução (um issue por bullet sem `textEn`, `path` = id do bullet; também `roleEn`, `courseEn`, `descriptionEn` usados).
- `resume-i18n.ts`: `headings(lang)` → pt: `Resumo, Experiência, Projetos, Habilidades, Formação, Idiomas`; en: `Summary, Experience, Projects, Skills, Education, Languages`. `formatPeriod(start, end, lang)` → pt `ago/2026 – dez/2026` e `ago/2026 – atual`; en `Aug 2026 – Dec 2026` e `Aug 2026 – Present`.

Regras de montagem (1 coluna, amigável a ATS, sem tabelas, sem imagens, fonte do sistema, CSS embutido, A4):
nome, `variant.headline`, linha de contato (local · e-mail · telefone · links), `variant.summary`; Experiência = experiências que têm pelo menos um bullet da variante, ordenadas por `start` decrescente, com os bullets na ordem de `variant.bulletIds`; Projetos = mesmo critério; Habilidades = `variant.skillNames` na ordem dada; Formação e Idiomas completos.

- [ ] **Step 1: Escrever os testes que falham** em `resume-html.spec.ts` usando o perfil de exemplo:
  - `variante pt usa títulos em português e datas "atual"`;
  - `variante en usa títulos em inglês, textEn e "Present"`;
  - `inclui só os bullets da variante, na ordem de bulletIds`;
  - `omite experiência sem bullets selecionados`;
  - `escapa & < > " '` — o bullet com `&` e `<` aparece como `&amp;` e `&lt;` (Review Focus 3);
  - `variante en com bullet sem textEn → TRANSLATION_MISSING listando o id` (Review Focus 2);
  - `variante inexistente → NOT_FOUND`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar com template literals e uma função `escapeHtml` (sem dependência de template engine).
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** Commit: `feat: renderiza CV da variante em HTML`.

### Task 6: API — PDF do CV

**Files:**
- Create: `src/resume/pdf.service.ts`, `src/resume/resume.controller.ts`, `src/resume/resume.module.ts`, `test/resume.e2e-spec.ts`
- Modify: `src/app.module.ts`, `package.json` (`postinstall` não; documentar `npx playwright install chromium` no README)

**Interfaces:**
- Consumes: `ProfileService.get`, `renderResumeHtml`.
- Produces: `PdfService.render(html: string): Promise<Buffer>` (um `Browser` Chromium lançado sob demanda e reaproveitado; fechado em `onModuleDestroy`; `page.pdf({ format: 'A4', printBackground: true, margin: 15mm em todos os lados })`).
- Rotas: `GET /resumes/variants` → `{ id, name, lang }[]` (lista vazia se não houver perfil); `GET /resumes/variants/:id/html` → `text/html`; `GET /resumes/variants/:id/pdf` → `application/pdf` com `Content-Disposition: inline; filename="cv-<id>.pdf"`.

- [ ] **Step 1: Escrever os testes que falham** em `test/resume.e2e-spec.ts` (com o exemplo importado):
  - `lista as variantes do exemplo` (`qa-pt`, `front-en`);
  - `sem perfil, a lista é vazia`;
  - `PDF de qa-pt → 200, application/pdf e corpo começa com %PDF`;
  - `variante inexistente → 404 NOT_FOUND`;
  - `variante en sem tradução → 422 TRANSLATION_MISSING` (alterar o perfil via `PUT` removendo um `translations.en.text`).
- [ ] **Step 2:** `npm run test:e2e` → FAIL.
- [ ] **Step 3:** Implementar `PdfService`, controller e módulo.
- [ ] **Step 4:** `npm run test:e2e` → PASS. Abrir `http://127.0.0.1:3001/resumes/variants/qa-pt/pdf` e conferir visualmente: 1 coluna, texto selecionável, cabe em 1–2 páginas.
- [ ] **Step 5:** Commit: `feat: gera PDF do CV com Playwright`.

### Task 7: API — CI e README

**Files:**
- Create: `.github/workflows/ci.yml`
- Modify: `README.md`

- [ ] **Step 1:** Workflow em `push` e `pull_request` para `main`: Node 22, serviço `postgres:16` com `career_copilot_test`, `npm ci`, `npx playwright install --with-deps chromium`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` com `TEST_DATABASE_URL` apontando para o serviço.
- [ ] **Step 2:** README para recrutador: o que é (3 linhas), o que já funciona (M1), arquitetura em um diagrama de texto, como rodar, decisões (local-first, anti-invenção, sem automação em sites), roadmap M0–M8, badge do CI.
- [ ] **Step 3:** Commits: `ci: adiciona pipeline de lint, tipos e testes` e `docs: completa o README da API`.
- [ ] **Step 4:** **Pedir o ok do dono** e então `git push`. Conferir que o CI passou (`gh run watch`).

### Task 8: Web — esqueleto Next.js, layout e CI

**Files:**
- Create: projeto via `npx create-next-app@latest . --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm` em `career-copilot-web/`; `npx shadcn@latest init`; `vitest.config.ts`; `.github/workflows/ci.yml`; `CLAUDE.md`; `README.md`; `.env.example`
- Modify: `src/app/layout.tsx`, `src/app/page.tsx`, `.gitignore`

**Interfaces:**
- Produces: layout com barra lateral (links "Perfil" → `/perfil`, "CVs" → `/cvs`), `lang="pt-BR"`; `/` redireciona para `/perfil`. Scripts: `dev`, `build`, `lint`, `typecheck`, `test` (`vitest run`, jsdom + Testing Library), `api:types`.
- `.env.example`: `API_URL=http://127.0.0.1:3001` e `NEXT_PUBLIC_API_URL=http://127.0.0.1:3001` (o segundo só para links de PDF abertos pelo navegador).

- [ ] **Step 1:** Gerar o projeto e o shadcn (componentes `button`, `card`, `textarea`, `alert`, `badge`).
- [ ] **Step 2: Escrever o teste que falha** `src/app/layout.spec.tsx`: renderiza os links "Perfil" e "CVs" com os `href` certos.
- [ ] **Step 3:** Implementar o layout. `npm test` → PASS; `npm run build` passa.
- [ ] **Step 4:** CI (Node 22: `npm ci`, `lint`, `typecheck`, `test`, `build`), `CLAUDE.md` (mesmas regras globais + "a web nunca chama LLM; tudo passa pela API"), README inicial, `.gitignore` com `.env*` exceto `.env.example`.
- [ ] **Step 5:** Commits: `chore: cria projeto Next.js com Tailwind e shadcn` e `feat: adiciona layout com navegação`, `ci: adiciona pipeline da web`.

### Task 9: Web — cliente tipado da API

**Files:**
- Create: `src/lib/api/schema.d.ts` (gerado), `src/lib/api/client.ts`, `src/lib/api/client.spec.ts`, `src/components/api-offline.tsx`
- Modify: `package.json`

**Interfaces:**
- Consumes: OpenAPI da Task 4 em `http://127.0.0.1:3001/docs-json`.
- Produces: script `api:types` = `openapi-typescript http://127.0.0.1:3001/docs-json -o src/lib/api/schema.d.ts` (o arquivo gerado é commitado, para o CI não precisar da API); `type Profile` reexportado do schema gerado; `type ApiResult<T> = { ok: true; data: T } | { ok: false; kind: 'offline' } | { ok: false; kind: 'error'; status: number; error: { code: string; message: string; issues?: { path: string; message: string }[] } }`; funções `getProfile(): Promise<ApiResult<Profile>>`, `importProfile(yaml: string): Promise<ApiResult<Profile>>`, `listVariants(): Promise<ApiResult<{ id: string; name: string; lang: 'pt-BR' | 'en' }[]>>`; `<ApiOffline />` com o texto exato do Review Focus 4.

- [ ] **Step 1:** Com a API rodando, `npm run api:types`.
- [ ] **Step 2: Escrever os testes que falham** em `client.spec.ts` (mock de `fetch`): `fetch rejeitado (ECONNREFUSED) → kind "offline"`; `404 → kind "error" com error.code NOT_FOUND`; `200 → ok com data`.
- [ ] **Step 3:** Implementar com `openapi-fetch` (`baseUrl` = `process.env.API_URL`, `cache: 'no-store'`).
- [ ] **Step 4:** `npm test` → PASS. Commit: `feat: adiciona cliente tipado da API`.

### Task 10: Web — página Perfil

**Files:**
- Create: `src/app/perfil/page.tsx`, `src/app/perfil/actions.ts`, `src/components/profile-import-form.tsx`, `src/components/profile-import-form.spec.tsx`, `src/components/profile-summary.tsx`

**Interfaces:**
- Consumes: `getProfile`, `importProfile`, `ApiOffline`.
- Produces: server action `importProfileAction(prev: ImportState, formData: FormData): Promise<ImportState>` com `type ImportState = { status: 'idle' } | { status: 'ok' } | { status: 'error'; message: string; issues: { path: string; message: string }[] }`.

Comportamento:
- API fora do ar → só `<ApiOffline />` (Review Focus 4).
- Sem perfil (404) → card "Nenhum perfil ainda" + formulário de import (Review Focus 5).
- Com perfil → resumo (nome, nº de experiências, projetos, skills, variantes), botão "Exportar YAML" (link para `NEXT_PUBLIC_API_URL/profile/export`) e o formulário de import (substitui o perfil; texto de aviso: "Importar substitui o perfil atual.").
- Formulário: `textarea` (YAML) **ou** arquivo `.yaml`; erros listados como `path — mensagem`; sucesso → `revalidatePath('/perfil')`.

- [ ] **Step 1: Escrever os testes que falham** em `profile-import-form.spec.tsx`: `mostra cada issue como "path — mensagem"` quando o estado é erro; `mostra aviso de substituição`; `botão fica desabilitado enquanto envia`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar página, action, formulário e resumo.
- [ ] **Step 4:** `npm test` → PASS. Verificação manual com API e web rodando: banco vazio → estado vazio; importar `examples/profile.example.yaml` da API → resumo aparece; importar YAML quebrado → erro com linha; parar a API → mensagem de API fora do ar.
- [ ] **Step 5:** Commit: `feat: adiciona página de perfil com import e export`.

### Task 11: Web — página CVs

**Files:**
- Create: `src/app/cvs/page.tsx`, `src/components/variant-list.tsx`, `src/components/variant-list.spec.tsx`

**Interfaces:**
- Consumes: `listVariants`, `ApiOffline`.
- Produces: `<VariantList variants={...} apiUrl={string} />`.

Comportamento: lista nome + badge do idioma (`PT`/`EN`) + botões "Abrir PDF" (`{apiUrl}/resumes/variants/{id}/pdf`, nova aba) e "Ver HTML"; lista vazia → "Nenhuma variante. Adicione variantes no YAML do perfil." com link para `/perfil`; API fora do ar → `<ApiOffline />`.

- [ ] **Step 1: Escrever os testes que falham:** `renderiza um item por variante com o link do PDF`; `lista vazia mostra a mensagem e o link para /perfil`.
- [ ] **Step 2:** `npm test` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm test` → PASS; `npm run build` passa. Verificação manual: abrir o PDF das duas variantes do exemplo.
- [ ] **Step 5:** Commits: `feat: adiciona página de CVs` e `docs: completa o README da web`. **Pedir o ok do dono** e `git push`; conferir o CI.

### Task 12: Perfil real do dono (fora dos repositórios)

**Files:**
- Create: `../private/profile.yaml` (em `career-copilot/private/`, **nunca** em um dos repos)

- [ ] **Step 1:** Montar o YAML a partir de `../private/CONTEXTO_COMPLETO.md` (seções "Acervo profissional": experiências, projetos, habilidades com evidência, formação, idiomas) e dos CVs em `../../Carreira/curriculos/` (só leitura). Bullets copiados dos fatos registrados, sem inventar número nem tecnologia; faculdade não conta como experiência profissional.
- [ ] **Step 2:** Criar as variantes a partir do índice de currículos (QA PT/EN, Full-stack PT/EN, Front-end PT/EN, UX/UI PT/EN, Games PT/EN, Administrativo PT), com o `sourceDocUrl` quando o link existir.
- [ ] **Step 3:** `npm run seed -- ../private/profile.yaml` na API → sem erros de validação.
- [ ] **Step 4:** Gerar o PDF de `qa-pt` e mostrar ao dono o YAML e o PDF para correção. Aplicar as correções dele. Nada é commitado.
