# DNS e HTTPS com domínio próprio. Tudo opcional: com var.dominio vazio nada daqui é criado
# e o site/API continuam acessíveis pelos endereços padrão da AWS.
#   <dominio>      -> CloudFront (dashboard e widget)
#   api.<dominio>  -> API Gateway (domínio customizado regional)
locals {
  tem_dominio = var.dominio != ""
  dominio_api = "api.${var.dominio}"
}

resource "aws_route53_zone" "principal" {
  count = local.tem_dominio ? 1 : 0
  name  = var.dominio
}

# Certificado do CloudFront: precisa estar em us-east-1
resource "aws_acm_certificate" "site" {
  count             = local.tem_dominio ? 1 : 0
  provider          = aws.virginia
  domain_name       = var.dominio
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

# Certificado da API (endpoint regional): na região da própria API
resource "aws_acm_certificate" "api" {
  count             = local.tem_dominio ? 1 : 0
  domain_name       = local.dominio_api
  validation_method = "DNS"

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_route53_record" "validacao_site" {
  for_each = local.tem_dominio ? {
    for o in aws_acm_certificate.site[0].domain_validation_options : o.domain_name => o
  } : {}
  zone_id         = aws_route53_zone.principal[0].zone_id
  name            = each.value.resource_record_name
  type            = each.value.resource_record_type
  records         = [each.value.resource_record_value]
  ttl             = 60
  allow_overwrite = true
}

resource "aws_route53_record" "validacao_api" {
  for_each = local.tem_dominio ? {
    for o in aws_acm_certificate.api[0].domain_validation_options : o.domain_name => o
  } : {}
  zone_id         = aws_route53_zone.principal[0].zone_id
  name            = each.value.resource_record_name
  type            = each.value.resource_record_type
  records         = [each.value.resource_record_value]
  ttl             = 60
  allow_overwrite = true
}

resource "aws_acm_certificate_validation" "site" {
  count                   = local.tem_dominio ? 1 : 0
  provider                = aws.virginia
  certificate_arn         = aws_acm_certificate.site[0].arn
  validation_record_fqdns = [for r in aws_route53_record.validacao_site : r.fqdn]
}

resource "aws_acm_certificate_validation" "api" {
  count                   = local.tem_dominio ? 1 : 0
  certificate_arn         = aws_acm_certificate.api[0].arn
  validation_record_fqdns = [for r in aws_route53_record.validacao_api : r.fqdn]
}

resource "aws_route53_record" "site" {
  count   = local.tem_dominio && var.habilitar_cdn ? 1 : 0
  zone_id = aws_route53_zone.principal[0].zone_id
  name    = var.dominio
  type    = "A"

  alias {
    name                   = aws_cloudfront_distribution.site[0].domain_name
    zone_id                = aws_cloudfront_distribution.site[0].hosted_zone_id
    evaluate_target_health = false
  }
}

resource "aws_api_gateway_domain_name" "api" {
  count                    = local.tem_dominio ? 1 : 0
  domain_name              = local.dominio_api
  regional_certificate_arn = aws_acm_certificate_validation.api[0].certificate_arn
  security_policy          = "TLS_1_2"

  endpoint_configuration {
    types = ["REGIONAL"]
  }
}

resource "aws_api_gateway_base_path_mapping" "api" {
  count       = local.tem_dominio ? 1 : 0
  api_id      = aws_api_gateway_rest_api.api.id
  stage_name  = aws_api_gateway_stage.prod.stage_name
  domain_name = aws_api_gateway_domain_name.api[0].domain_name
}

resource "aws_route53_record" "api" {
  count   = local.tem_dominio ? 1 : 0
  zone_id = aws_route53_zone.principal[0].zone_id
  name    = local.dominio_api
  type    = "A"

  alias {
    name                   = aws_api_gateway_domain_name.api[0].regional_domain_name
    zone_id                = aws_api_gateway_domain_name.api[0].regional_zone_id
    evaluate_target_health = false
  }
}
