# Rastreabilidade: requisito → código → teste → infraestrutura → diagrama

Cada linha liga um requisito do enunciado (Projeto 4 do TDE) ou um diferencial do Feedbly ao
código que o implementa, ao teste que o comprova, ao recurso Terraform que o provisiona e à página
do diagrama (`docs/diagrams/Feedbly_Diagramas_Arquitetura.drawio`) que o representa.

## Critérios de avaliação do Projeto 4

| Requisito | Código | Teste | Terraform | Diagrama |
| --- | --- | --- | --- | --- |
| Integração funcional com a API de IA (Gemini), chave segura | `src/lib/sentiment.ts`, `src/lib/secrets.ts` | `tests/sentiment.test.ts` (chave em cabeçalho, nunca na URL), `tests/notify.test.ts` (cache do segredo) | `secrets.tf`, `iam.tf` (role `classify` lê só o segredo da Gemini) | 1 e 3 |
| Processamento e estruturação da resposta da IA | `classificacaoSchema` em `src/lib/schemas.ts`; `responseSchema` em `sentiment.ts` | `tests/schemas.test.ts`, `tests/sentiment.test.ts` (JSON inválido, urgência fora de 0-10) |: | 2 |
| Salvamento do resultado no banco | `atualizarClassificacao` em `src/lib/repository.ts`; `src/handlers/classify.ts` | `tests/repository.test.ts`, `tests/classify.test.ts` | `dynamodb.tf` | 1 e 2 |
| Endpoint testável (Postman/Insomnia) demonstrando o fluxo completo | `src/handlers/ingest.ts`, `src/handlers/read.ts` | `postman/feedbly.postman_collection.json` (9 requisições com testes automáticos) | `apigw.tf` | 2 |

## Diferenciais do produto

| Diferencial | Código | Teste | Terraform | Diagrama |
| --- | --- | --- | --- | --- |
| Multi-tenant real (isolamento por empresa) | `src/lib/auth.ts` (tenant vem da API Key ou do claim do JWT, nunca do cliente); chave `EMPRESA#<id>` em `src/lib/keys.ts` | `tests/ingest.test.ts` (rejeita `empresaId` no corpo; 403 sem vínculo), `tests/read.test.ts` (ignora `empresaId` da query string) | `cognito.tf` (`custom:empresaId` imutável, cliente sem permissão de escrita), `dynamodb.tf` (mapeamento APIKEY#) | 3 |
| Tema e score de urgência (0 a 10), além do sentimento | `INSTRUCAO_DO_SISTEMA` e `responseSchema` em `sentiment.ts` | `tests/sentiment.test.ts`; `tests/ia/dataset.json` + `scripts/eval-ia.ts` (acurácia do prompt) |: | 2 |
| Motor de alertas em tempo real | `src/lib/alert.ts`, `src/handlers/classify.ts` (publica no SNS), `src/handlers/notify.ts` (Slack) | `tests/alert-metrics.test.ts`, `tests/classify.test.ts`, `tests/notify.test.ts` | `sns.tf`, `secrets.tf` | 1 e 2 |
| Empacotamento em contêiner e registry (Parte 2) | `Dockerfile`, `.dockerignore` | etapa `docker` do `ci.yml` (build e conferência dos handlers) | `lambda.tf` (`package_type = "Image"`), `infra/bootstrap/main.tf` (ECR) | 1 e 4 |
| Domínio próprio, DNS e HTTPS (Parte 2) | n/a | n/a | `dns.tf` (Route 53, ACM, domínio da API), `frontend.tf` (alias no CloudFront) | 1 |
| Limites de requisição e custo (Parte 2) | n/a | n/a | `apigw.tf` (usage plan), `monitoring.tf` (orçamento) | 1 e 3 |
| Painel analítico agregado (tendência e ranking de temas) | `src/lib/metrics.ts`, `GET /api/v1/metrics` em `src/handlers/read.ts` | `tests/alert-metrics.test.ts`, `tests/read.test.ts` | `apigw.tf` | 1 |
| Widget embutível | `frontend/widget.js` | verificação manual (`frontend/index.html`) | `frontend.tf` (S3 + CloudFront) | 1 |
| Idempotência na ingestão | `salvarFeedback` (transação IDEMP#) e reenvio condicional em `ingest.ts` | `tests/ingest.test.ts` (2 cenários) | `dynamodb.tf` (TTL de 24 h) | 2 |

## Segurança, escalonamento e operação

| Requisito | Código | Teste | Terraform | Diagrama |
| --- | --- | --- | --- | --- |
| Validação de entrada (limite de 2.000 caracteres, esquema) | `ingestSchema` (Zod) | `tests/schemas.test.ts`, `tests/ingest.test.ts` | `apigw.tf` (modelo JSON + `request_validator`: rejeita antes da Lambda) | 3 |
| Mitigação de prompt injection | instrução do sistema separada do texto do cliente, texto entre delimitadores | `tests/sentiment.test.ts`; caso de injeção em `tests/ia/dataset.json` |: | 3 |
| Rate limiting | usage plan e throttling do API Gateway (`429`) | `postman/` (passo 4) | `apigw.tf` (`usage_plan`, `method_settings`) | 3 |
| IAM de menor privilégio por função |: |: | `iam.tf` (4 roles, cada uma só com as ações e recursos que usa) | 3 |
| Fila desacopla a IA (202 imediato, retry, DLQ) | `ingest.ts` (202), `classify.ts` (`batchItemFailures`) | `tests/classify.test.ts` (falha parcial) | `sqs.tf` (`maxReceiveCount = 3`), `lambda.tf` (`maximum_concurrency = 5`) | 2 |
| Observabilidade e controle de custo | logs estruturados nas Lambdas |: | `monitoring.tf` (DLQ, idade da fila, erros, 5XX, orçamento) | 3 |
| Deploy sem chave fixa; infraestrutura versionada |: | CI: `fmt`, `validate`, `plan` | `infra/bootstrap/main.tf` (OIDC), `.github/workflows/ci.yml` e `cd.yml` | 4 |

## O que NÃO está implementado nesta entrega (planejado)

Para não haver divergência entre o documento e o código, estes itens do relatório continuam apenas planejados:

| Item | Situação |
| --- | --- |
| `GET /api/v1/alerts`, `POST /api/v1/companies`, `PATCH /api/v1/companies/{id}/settings`, `DELETE .../data` (LGPD) | rotas não criadas; hoje o limiar de urgência fica no item `EMPRESA#<id>/METADATA` (padrão 8) |
| Gráficos do painel (Design System) | o painel do gestor (`frontend/gestor.html`) já tem alertas, lista, filtro e detalhe; faltam o gráfico de tendência e o ranking de temas |
| AWS WAF | fora do MVP (custo desde a primeira requisição) |
| Resumo e "ação sugerida" por IA | não fazem parte do Feedbly (eram do FeedbackAI) |
| Teste de ponta a ponta automatizado no CI | coleção Postman pronta para rodar com Newman contra o ambiente implantado |

## Resultado da última execução local

`npm run lint`, `npm run typecheck`, `npm test` (47 testes) e `npm run build` passam. Cobertura de linhas dos
serviços de domínio: 97%. `terraform fmt` e `terraform validate` passaram também depois da migração das Lambdas para imagem e do DNS, e rodam novamente em todo pull request. O `terraform apply` roda no CD a cada merge na `main`.
