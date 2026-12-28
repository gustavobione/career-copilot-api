# career-copilot — Claude do dono e app completo — Design

> Data: 28/12/2026 · Status: aprovado pelo dono em 28/12/2026
> Complementa `2026-12-21-career-copilot-design.md`. Onde os dois divergem, vale este.

## 1. Intenção

O dono quer o app inteiro funcionando (Radar, Pipeline, Posts, Dados, Estudar) e quer que a parte de IA use o
**plano do Claude que ele já paga**, sem chave de API e sem gasto novo. O app deve buscar as vagas e freelas sozinho
quando ele pedir, nos sites que ele já usa, e pesquisar assuntos para os posts.

**Falha mesmo que "funcione":** gerar cobrança extra; mandar nome ou contato para fora; mostrar vaga que não existe;
inventar algo no CV; entrar logado em qualquer site.

## 2. O que foi testado antes deste desenho (28/12/2026)

- A extensão do Claude Code no VS Code traz o programa `claude.exe`, já logado no plano do dono.
- Um programa comum chamou `claude -p` com esse login, sem chave de API, e recebeu JSON no formato pedido em 3 s.
- Três pesquisas na web pelo mesmo caminho levaram de 19 a 32 s e trouxeram links reais de vagas, freelas e assuntos de
  post. **Problema visto:** a busca não garante data; parte das vagas podia estar encerrada.
- Documentação oficial: `claude -p` com login de plano consome o limite do próprio plano. Uma mudança nessa regra foi
  anunciada e está pausada desde 15/06/2026, sem data.

## 3. Abordagens consideradas

| Abordagem | Prós | Contras |
|---|---|---|
| **A. O app chama o Claude Code do dono (`claude -p`)** ✅ escolhida | Sem custo novo; botões funcionam dentro do app | Divide o limite do plano com o uso normal do Claude Code; depende de regra que a Anthropic pode mudar |
| B. API paga do Claude | Mais estável, sem limite do plano | Paga por uso; recusada pelo dono |
| C. O app só monta o texto e o dono cola no claude.ai | Sem custo e sem integração | Manual a cada vaga |

Se a regra do plano mudar, só o módulo `llm` é trocado. C fica como saída de emergência, não será construída agora.

## 4. Módulo `llm`: o Claude do dono

- **Onde está o programa:** `CLAUDE_PATH` do `.env` (opcional) → `claude` no PATH → a versão mais nova da extensão do
  VS Code. O dono não configura nada.
- **Garantia de não cobrar:** antes da primeira chamada o app confere que o login é do plano (`authMethod: claude.ai`).
  O processo filho nunca recebe `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` nem variáveis de outros provedores. Se o login
  não for do plano, a chamada não acontece. `ANTHROPIC_API_KEY` e `LLM_PROVIDER` saem do `.env.example`, e o adaptador Gemini sai do escopo.
- **Isolamento:** sem as configurações, plugins e servidores MCP do dono, sem salvar a conversa, em pasta vazia. O texto vai
  pela entrada padrão, não na linha de comando. Nunca tem acesso a arquivos nem a comandos.
- **Resposta:** JSON validado com Zod; se vier errado, uma nova tentativa; depois, erro na tela.
- **Fila:** uma chamada por vez, limite de 2 minutos cada, com andamento e botão de cancelar.
- **Limite do plano atingido:** a tela diz isso, o pedido pode ser repetido depois e o resto do app segue funcionando.
- **Modelos:** Sonnet para buscar e ler; Opus para CV adaptado, carta, proposta e post. Trocável no `.env`.
- **Situação na tela:** o app mostra se o Claude está conectado. O dono faz login pelo Claude Code; o app nunca pede nem guarda senha.

### O que sai do PC em cada chamada

| Tarefa | O que é enviado | Ferramentas do Claude |
|---|---|---|
| Ler CV | Texto do PDF sem nome, e-mail, telefone, documentos, endereço e links | nenhuma |
| Buscar vagas e freelas | Cargos, modelo de trabalho e cidade do alvo | só pesquisa na web |
| Ler vaga | Texto público da vaga | nenhuma |
| CV adaptado, carta, proposta | Itens do perfil e a vaga, sem identidade | nenhuma |
| Ideias de post | Temas escolhidos | só pesquisa na web |
| Rascunho de post | A ideia, itens do perfil e exemplos de texto do dono | nenhuma |

O dono também pode mandar ocultar termos. Eles ficam guardados só no banco local, valem para todas as importações
seguintes e podem ser vistos e tirados da lista quando ele quiser.

Texto de vaga vem de fora e pode trazer instruções escondidas. Por isso a chamada que pesquisa na web nunca recebe dados do
perfil, e a que recebe dados do perfil nunca tem ferramenta.

## 5. Etapas

Cada etapa tem plano próprio, revisão por tarefa, um pull request por repositório e termina com algo que o dono usa.

### Etapa 1 — Claude conectado e CVs em PDF

- Tela Perfil: enviar **um ou mais PDFs**. O texto é lido no PC. PDF só com imagem: a tela avisa e para ali.
- O dono vê o texto que vai sair, já sem os dados pessoais, pode apagar mais e só então confirma.
- **Cada PDF vira uma variante de CV.** O primeiro cria o perfil-mestre; os seguintes juntam: mesma empresa e mesmo início =
  mesma experiência; texto idêntico não duplica; texto diferente entra como outro item. PDF em inglês vira a tradução dos itens
  correspondentes; o que não tiver par fica marcado para o dono decidir.
- O Claude **copia** as frases, não reescreve. O app confere cada texto contra o PDF e marca o que não achar.
- Campos que o CV não traz (nível da skill, mês de uma data, cargos e cidades do alvo, salário) ficam vazios e a tela pede. Nada é chutado.
- Revisão num formulário, que depois é a tela de **editar o perfil**. Antes de substituir, o app oferece baixar o perfil atual em YAML.
- O PDF não é guardado. A API recebe `application/pdf`, até 5 MB por arquivo; `multipart/form-data` não é aceito, porque
  qualquer página da web conseguiria enviar.

### Etapa 2 — Radar e Oportunidade

- **Buscar agora** (emprego e freela) e **colar vaga**. A nota aparece sozinha.
- Fontes em três níveis:

| Nível | Fontes | Como |
|---|---|---|
| Automática, sem gastar o Claude | Vagas em issues do GitHub (`frontendbr`, `backend-br`, `react-brasil`, `qa-brasil`), Remotive, Himalayas, Jobicy | API pública, com crédito e link |
| Pesquisa do Claude | Gupy, Sólides, ProgramaThor, 99Freelas e outros sites públicos | Traz o link; o app só abre a página se o site permitir |
| Só colar o texto | LinkedIn, Catho, Indeed, Glassdoor, Vagas.com, Coodesh, GeekHunter, Workana, Upwork, Fiverr | Exigem login, proíbem robô, bloqueiam ou ainda não foram conferidos |

- **Regra para abrir uma página:** o `robots.txt` permite, os termos não proíbem e o site está numa lista fixa no código. Conferido
  até agora: 99Freelas e ProgramaThor. Gupy e Sólides são conferidos no começo da etapa. Fora da lista, o cartão mostra o link e
  pede a descrição colada.
- Vaga encerrada ou página que não abre é marcada. Sem data, o cartão diz "sem data". O link sempre vem da fonte.
- **Nota calculada pelo app, não pelo Claude:** 70 pontos pelos requisitos obrigatórios atendidos, 20 pelos desejáveis, 10 pela
  senioridade. Parte ausente na vaga tem o peso repartido entre as outras; sem requisito legível, "sem nota".
  Contam skills (com apelidos) e idiomas; formação e tempo de experiência aparecem como "confira".
  70 ou mais: aplicar; 50 a 69: talvez; abaixo: pular. Salário abaixo do mínimo, cidade ou modelo fora do alvo e vaga exclusiva
  para um grupo viram alerta e baixam a recomendação um nível.
- Melhor CV: a variante que cobre mais requisitos obrigatórios; empate, mais desejáveis.
- Duplicadas: mesmo link, ou mesma empresa e mesmo título em 30 dias.

### Etapa 3 — Pipeline e Hoje

- "Apliquei" na Oportunidade cria o cartão, com data, plataforma, CV usado e texto enviado.
- Kanban de Emprego e de Freela, com as etapas da §5.3 do design original. Arrastar grava o histórico; também dá para mudar pelo teclado.
- Próximo follow-up por candidatura; `NO_RESPONSE` após 21 dias sem mudança.
- Hoje: follow-ups vencidos, melhores oportunidades novas e placar (o post da semana entra na etapa 5). Importa o CSV antigo.

### Etapa 4 — CV adaptado, carta e proposta

- Reordena e reescreve itens do perfil para a vaga, com o antes e depois lado a lado, e gera o PDF.
- Carta curta (emprego) ou proposta (freela; preço e prazo são sempre do dono). Botão de copiar.
- Vale o validador anti-invenção da §5.4 do design original, com testes.

### Etapa 5 — Posts

- **Pesquisar assuntos:** traz ideias recentes com o link da fonte e o ângulo sugerido. Não lê o LinkedIn.
- O dono escolhe; o app rascunha em primeira pessoa, curto, usando exemplos de texto dele guardados só no banco local.
- Validador: número e tecnologia precisam estar no perfil ou na fonte, e a fonte aparece ao lado do rascunho.
- Calendário semanal, copiar e marcar como publicado. Publicar é sempre manual.

### Etapa 6 — Dados e Estudar

- Como no design original (§5.2 e §5.5). Sem IA. Vem por último porque precisa de histórico das etapas 2 e 3.

**Fora por enquanto:** alertas do Gmail (pede configuração no Google Cloud), busca agendada (gastaria o limite do plano sem o
dono ver), demo pública.

## 6. Qualidade

- O Claude é sempre simulado nos testes automáticos. Cada etapa fecha com uma conferência real, com poucas chamadas.
- Dados de teste fictícios. PDFs de teste são gerados pelo próprio app a partir do perfil de exemplo.
- Prompts em `prompts/`, um arquivo por tarefa, com versão.
- Toda tela funciona em claro e escuro, por teclado, e mostra carregando, vazio e erro.

## 7. O que depende do dono

- Em `claude.ai/settings/usage`, deixar os créditos de uso desligados. Com eles ligados, passar do limite do plano é cobrado.
- Em `claude.ai/settings/data-privacy-controls`, decidir se os dados podem treinar modelos. Desligado, a Anthropic guarda por
  30 dias; ligado, por 5 anos.
- Refazer o login no Claude Code quando ele expirar.

## 8. Deixado para o construtor

Tabelas do banco, textos dos prompts, biblioteca de leitura de PDF, visual das telas e nomes de componentes, dentro das regras acima.
