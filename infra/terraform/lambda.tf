# As quatro funções usam a mesma imagem de contêiner (Dockerfile na raiz), publicada no ECR pelo CD.
# Cada função escolhe o handler pelo command da imagem.
data "aws_ecr_repository" "funcoes" {
  name = "feedbly-funcoes"
}

locals {
  funcoes = {
    ingest   = { timeout = 10, memoria = 256 }
    classify = { timeout = 30, memoria = 256 }
    read     = { timeout = 10, memoria = 256 }
    notify   = { timeout = 10, memoria = 128 }
  }

  ambiente = {
    ingest = {
      TABLE_NAME = aws_dynamodb_table.feedbly.name
      QUEUE_URL  = aws_sqs_queue.classificacao.url
    }
    classify = {
      TABLE_NAME       = aws_dynamodb_table.feedbly.name
      TOPIC_ARN        = aws_sns_topic.alertas.arn
      GEMINI_SECRET_ID = aws_secretsmanager_secret.gemini.name
      GEMINI_MODEL     = var.gemini_model
    }
    read = {
      TABLE_NAME = aws_dynamodb_table.feedbly.name
    }
    notify = {
      SLACK_SECRET_ID = aws_secretsmanager_secret.slack.name
    }
  }
}

resource "aws_cloudwatch_log_group" "lambda" {
  for_each          = local.funcoes
  name              = "/aws/lambda/${var.nome}-${each.key}"
  retention_in_days = var.log_retention_days
}

resource "aws_lambda_function" "this" {
  for_each      = local.funcoes
  function_name = "${var.nome}-${each.key}"
  role          = aws_iam_role.lambda[each.key].arn
  package_type  = "Image"
  image_uri     = "${data.aws_ecr_repository.funcoes.repository_url}:${var.image_tag}"
  timeout       = each.value.timeout
  memory_size   = each.value.memoria

  image_config {
    command = ["${each.key}/index.handler"]
  }

  environment {
    variables = local.ambiente[each.key]
  }

  depends_on = [aws_cloudwatch_log_group.lambda]
}

# Fila -> Lambda de classificação, em lotes, com freio de concorrência (protege a cota da Gemini)
resource "aws_lambda_event_source_mapping" "classificacao" {
  event_source_arn        = aws_sqs_queue.classificacao.arn
  function_name           = aws_lambda_function.this["classify"].arn
  batch_size              = 10
  function_response_types = ["ReportBatchItemFailures"]

  scaling_config {
    maximum_concurrency = 5
  }
}
