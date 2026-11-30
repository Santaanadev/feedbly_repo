variable "aws_region" {
  type    = string
  default = "us-east-2"
}

variable "nome" {
  type    = string
  default = "feedbly"
}

variable "gemini_model" {
  description = "Modelo da Gemini API. Confirme o nome vigente no Google AI Studio."
  type        = string
  default     = "gemini-3.1-flash-lite"
}

variable "alert_email" {
  description = "E-mail para alertas de feedback crítico, alarmes e orçamento. Vazio = sem assinatura de e-mail."
  type        = string
  default     = ""
}

variable "log_retention_days" {
  type    = number
  default = 7
}

variable "throttle_rate" {
  description = "Requisições por segundo permitidas por estágio/chave."
  type        = number
  default     = 20
}

variable "throttle_burst" {
  type    = number
  default = 40
}

variable "quota_diaria" {
  description = "Cota diária de requisições do usage plan (protege o Free Tier)."
  type        = number
  default     = 10000
}

variable "orcamento_mensal_usd" {
  type    = number
  default = 5
}

variable "dias_recuperacao_segredo" {
  description = "0 = exclusão imediata (útil no terraform destroy acadêmico); 7-30 em produção."
  type        = number
  default     = 0
}

variable "image_tag" {
  description = "Tag da imagem das funções no ECR (o CD usa o SHA do commit)."
  type        = string
}

variable "dominio" {
  description = "Domínio próprio (ex.: feedbly.click). Vazio = usa os endereços padrão da AWS, sem Route 53."
  type        = string
  default     = ""
}

variable "habilitar_cdn" {
  description = "Cria a distribuição CloudFront. Contas novas da AWS podem precisar de verificação antes de usar o CloudFront; use false até liberar."
  type        = bool
  default     = true
}
