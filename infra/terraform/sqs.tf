resource "aws_sqs_queue" "dlq" {
  name                      = "${var.nome}-classificacao-dlq"
  message_retention_seconds = 1209600 # 14 dias
  sqs_managed_sse_enabled   = true
}

resource "aws_sqs_queue" "classificacao" {
  name                       = "${var.nome}-classificacao"
  visibility_timeout_seconds = 180 # >= 6x o timeout da Lambda de classificação (30 s)
  message_retention_seconds  = 345600
  sqs_managed_sse_enabled    = true

  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dlq.arn
    maxReceiveCount     = 3
  })
}
