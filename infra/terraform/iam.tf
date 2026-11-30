data "aws_iam_policy_document" "assume_lambda" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

locals {
  papeis = ["ingest", "classify", "read", "notify"]
}

resource "aws_iam_role" "lambda" {
  for_each           = toset(local.papeis)
  name               = "${var.nome}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.assume_lambda.json
}

# Logs no CloudWatch (somente do próprio log group da função)
resource "aws_iam_role_policy_attachment" "logs" {
  for_each   = toset(local.papeis)
  role       = aws_iam_role.lambda[each.key].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# --- Menor privilégio: cada função só acessa o que usa ---------------------------------

resource "aws_iam_role_policy" "ingest" {
  name = "ingest"
  role = aws_iam_role.lambda["ingest"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["dynamodb:GetItem", "dynamodb:PutItem"], Resource = aws_dynamodb_table.feedbly.arn },
      { Effect = "Allow", Action = ["sqs:SendMessage"], Resource = aws_sqs_queue.classificacao.arn },
    ]
  })
}

resource "aws_iam_role_policy" "classify" {
  name = "classify"
  role = aws_iam_role.lambda["classify"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"], Resource = aws_sqs_queue.classificacao.arn },
      { Effect = "Allow", Action = ["dynamodb:GetItem", "dynamodb:UpdateItem", "dynamodb:PutItem"], Resource = aws_dynamodb_table.feedbly.arn },
      { Effect = "Allow", Action = ["sns:Publish"], Resource = aws_sns_topic.alertas.arn },
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = aws_secretsmanager_secret.gemini.arn },
    ]
  })
}

resource "aws_iam_role_policy" "read" {
  name = "read"
  role = aws_iam_role.lambda["read"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["dynamodb:GetItem", "dynamodb:Query"], Resource = aws_dynamodb_table.feedbly.arn },
    ]
  })
}

resource "aws_iam_role_policy" "notify" {
  name = "notify"
  role = aws_iam_role.lambda["notify"].id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = aws_secretsmanager_secret.slack.arn },
    ]
  })
}
