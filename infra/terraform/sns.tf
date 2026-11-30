# Alertas de feedback crítico (negócio)
resource "aws_sns_topic" "alertas" {
  name = "${var.nome}-alertas"
}

resource "aws_sns_topic_subscription" "alerta_lambda" {
  topic_arn = aws_sns_topic.alertas.arn
  protocol  = "lambda"
  endpoint  = aws_lambda_function.this["notify"].arn
}

resource "aws_lambda_permission" "sns_notify" {
  statement_id  = "AllowSNS"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.this["notify"].function_name
  principal     = "sns.amazonaws.com"
  source_arn    = aws_sns_topic.alertas.arn
}

resource "aws_sns_topic_subscription" "alerta_email" {
  count     = var.alert_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.alertas.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# Alarmes operacionais (DLQ, erros, 5XX) - separado dos alertas de negócio
resource "aws_sns_topic" "operacao" {
  name = "${var.nome}-operacao"
}

resource "aws_sns_topic_subscription" "operacao_email" {
  count     = var.alert_email == "" ? 0 : 1
  topic_arn = aws_sns_topic.operacao.arn
  protocol  = "email"
  endpoint  = var.alert_email
}
