output "api_url" {
  value = "https://${aws_api_gateway_rest_api.api.id}.execute-api.${var.aws_region}.amazonaws.com/${aws_api_gateway_stage.prod.stage_name}"
}

output "sandbox_api_key_value" {
  value     = aws_api_gateway_api_key.sandbox.value
  sensitive = true
}

output "cognito_user_pool_id" {
  value = aws_cognito_user_pool.gestores.id
}

output "cognito_client_id" {
  value = aws_cognito_user_pool_client.dashboard.id
}

output "site_url" {
  value = var.habilitar_cdn ? "https://${aws_cloudfront_distribution.site[0].domain_name}" : ""
}

output "site_bucket" {
  value = aws_s3_bucket.site.bucket
}

output "fila_dlq_url" {
  value = aws_sqs_queue.dlq.url
}

output "dominio_nameservers" {
  description = "Aponte o registro de domínio para estes servidores de nomes."
  value       = local.tem_dominio ? aws_route53_zone.principal[0].name_servers : []
}

output "api_url_dominio" {
  value = local.tem_dominio ? "https://${local.dominio_api}" : ""
}

output "site_url_dominio" {
  value = local.tem_dominio ? "https://${var.dominio}" : ""
}
