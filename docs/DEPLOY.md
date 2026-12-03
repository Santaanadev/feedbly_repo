# Passo a passo do deploy

Pré-requisitos: conta AWS, AWS CLI configurado, Terraform ≥ 1.10, Node.js ≥ 20, chave da Gemini API
(Google AI Studio) e um webhook de entrada do Slack.

## 1. Bootstrap (uma vez)

Cria o bucket do estado do Terraform, o repositório ECR das imagens e a role que o GitHub Actions assume via OIDC.

```bash
cd infra/bootstrap
terraform init
terraform apply -var github_repo=Santaanadev/freedbly-repo
```

Anote `role_arn_para_o_github` e `bucket_tfstate`. No GitHub: **Settings → Secrets and variables → Actions → Variables**:

| Variável | Valor |
| --- | --- |
| `AWS_ROLE_ARN` | `role_arn_para_o_github` |
| `TFSTATE_BUCKET` | `bucket_tfstate` |
| `ALERT_EMAIL` | e-mail que recebe alertas, alarmes e avisos de orçamento |
| `HABILITAR_CDN` | (opcional) `false` desliga o CloudFront, útil em conta nova ainda não liberada; padrão `true` |
| `DOMINIO` | (opcional) domínio próprio, ex.: `meudominio.click`; vazio usa os endereços padrão da AWS |

## 2. Imagem e infraestrutura

O CD faz tudo isto sozinho a cada merge na `main`. Manualmente, a ordem importa: a imagem precisa existir no ECR antes do `apply`.

```bash
npm ci
REGISTRY=$(aws sts get-caller-identity --query Account --output text).dkr.ecr.us-east-2.amazonaws.com
TAG=$(git rev-parse --short HEAD)
aws ecr get-login-password --region us-east-2 | docker login --username AWS --password-stdin $REGISTRY
docker build -t $REGISTRY/feedbly-funcoes:$TAG .
docker push $REGISTRY/feedbly-funcoes:$TAG

cd infra/terraform
terraform fmt -recursive ..        # formatação oficial (o CI confere com fmt -check)
cp backend.hcl.example backend.hcl # ajuste o nome do bucket
terraform init -backend-config=backend.hcl
terraform apply -var="image_tag=$TAG" -var="alert_email=seu@email.com"
```

### CloudFront em conta nova

Contas novas da AWS podem receber o erro `Your account must be verified before you can add new CloudFront resources`. Abra um caso no AWS Support (Account and billing) com essa mensagem. Enquanto isso, use `-var="habilitar_cdn=false"` (ou a variável `HABILITAR_CDN=false` no GitHub): tudo sobe, exceto o CloudFront. Depois da liberação, volte para `true` e aplique de novo.

### Domínio próprio (opcional)

Com `-var="dominio=meudominio.click"` o Terraform cria a zona no Route 53, os certificados e os registros. Faça em duas etapas, porque os certificados só validam depois que o domínio aponta para a zona:

```bash
terraform apply -target=aws_route53_zone.principal -var="image_tag=$TAG" -var="dominio=meudominio.click"
terraform output dominio_nameservers   # configure estes 4 servidores de nomes no registro do domínio
terraform apply -var="image_tag=$TAG" -var="dominio=meudominio.click" -var="alert_email=seu@email.com"
```

A propagação do DNS pode levar de minutos a algumas horas.

Depois do `apply`, confirme as inscrições de e-mail do SNS (chegam por e-mail).

## 3. Segredos (nunca no Git)

```bash
aws secretsmanager put-secret-value --secret-id feedbly/gemini-api-key --secret-string "<CHAVE_DA_GEMINI>"
aws secretsmanager put-secret-value --secret-id feedbly/slack-webhook  --secret-string "<URL_DO_WEBHOOK>"
```

## 4. Criar um gestor (Cognito) e testar

```bash
POOL=$(terraform output -raw cognito_user_pool_id)
CLIENT=$(terraform output -raw cognito_client_id)
aws cognito-idp admin-create-user --user-pool-id $POOL --username gestor@exemplo.com \
  --user-attributes Name=email,Value=gestor@exemplo.com Name=email_verified,Value=true Name=custom:empresaId,Value=demo \
  --message-action SUPPRESS
# o pool usa o e-mail como login, então o "username" interno é um ID
USUARIO=$(aws cognito-idp list-users --user-pool-id $POOL --filter 'email = "gestor@exemplo.com"' --query 'Users[0].Username' --output text)
read -s -p "Senha do gestor: " SENHA; echo
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username $USUARIO --password "$SENHA" --permanent
aws cognito-idp initiate-auth --client-id $CLIENT --auth-flow USER_PASSWORD_AUTH \
  --auth-parameters "USERNAME=gestor@exemplo.com,PASSWORD=$SENHA" --query 'AuthenticationResult.IdToken' --output text
```

Use o **ID token** (ele carrega `custom:empresaId`) na variável `idToken` do Postman. A chave de sandbox:
`terraform output -raw sandbox_api_key_value` → variável `apiKey`. Importe `postman/feedbly.postman_collection.json`,
ajuste `baseUrl` (`terraform output -raw api_url`) e execute a coleção na ordem.

## 5. Publicar o widget

O CD faz isso a cada merge na `main`. Manualmente: `aws s3 sync frontend s3://$(terraform output -raw site_bucket)`.

## 6. Desligar (evita qualquer custo)

```bash
terraform destroy -var="alert_email=seu@email.com"
```

## Avaliar a qualidade da IA (sempre que o prompt mudar)

```bash
GEMINI_API_KEY=... npm run eval:ia
```
