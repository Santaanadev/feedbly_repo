# Apenas os "cofres". Os VALORES nunca entram no Terraform nem no Git:
#   aws secretsmanager put-secret-value --secret-id feedbly/gemini-api-key --secret-string "<chave>"
resource "aws_secretsmanager_secret" "gemini" {
  name                    = "${var.nome}/gemini-api-key"
  description             = "Chave da Gemini API"
  recovery_window_in_days = var.dias_recuperacao_segredo
}

resource "aws_secretsmanager_secret" "slack" {
  name                    = "${var.nome}/slack-webhook"
  description             = "URL do webhook de entrada do Slack"
  recovery_window_in_days = var.dias_recuperacao_segredo
}
