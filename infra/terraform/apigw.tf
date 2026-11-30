resource "aws_api_gateway_rest_api" "api" {
  name = "${var.nome}-api"
  endpoint_configuration {
    types = ["REGIONAL"]
  }
}

# /api/v1/feedbacks, /api/v1/feedbacks/{id}, /api/v1/metrics
resource "aws_api_gateway_resource" "api" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_rest_api.api.root_resource_id
  path_part   = "api"
}

resource "aws_api_gateway_resource" "v1" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_resource.api.id
  path_part   = "v1"
}

resource "aws_api_gateway_resource" "feedbacks" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_resource.v1.id
  path_part   = "feedbacks"
}

resource "aws_api_gateway_resource" "feedback_id" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_resource.feedbacks.id
  path_part   = "{id}"
}

resource "aws_api_gateway_resource" "metrics" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  parent_id   = aws_api_gateway_resource.v1.id
  path_part   = "metrics"
}

# Validação do corpo do POST direto no API Gateway: lixo nem chega na Lambda.
resource "aws_api_gateway_model" "ingest" {
  rest_api_id  = aws_api_gateway_rest_api.api.id
  name         = "IngestFeedback"
  content_type = "application/json"
  schema = jsonencode({
    "$schema"            = "http://json-schema.org/draft-04/schema#"
    type                 = "object"
    required             = ["conteudo"]
    additionalProperties = false
    properties = {
      conteudo       = { type = "string", minLength = 1, maxLength = 2000 }
      nota           = { type = "integer", minimum = 1, maximum = 5 }
      clienteId      = { type = "string", maxLength = 100 }
      email          = { type = "string", maxLength = 254 }
      idempotencyKey = { type = "string", minLength = 8, maxLength = 100 }
    }
  })
}

resource "aws_api_gateway_request_validator" "corpo" {
  rest_api_id           = aws_api_gateway_rest_api.api.id
  name                  = "validar-corpo"
  validate_request_body = true
}

resource "aws_api_gateway_authorizer" "cognito" {
  rest_api_id     = aws_api_gateway_rest_api.api.id
  name            = "cognito-gestores"
  type            = "COGNITO_USER_POOLS"
  provider_arns   = [aws_cognito_user_pool.gestores.arn]
  identity_source = "method.request.header.Authorization"
}

locals {
  rotas = {
    post_feedbacks = { recurso = aws_api_gateway_resource.feedbacks.id, metodo = "POST", funcao = "ingest", cognito = false }
    get_feedbacks  = { recurso = aws_api_gateway_resource.feedbacks.id, metodo = "GET", funcao = "read", cognito = true }
    get_feedback   = { recurso = aws_api_gateway_resource.feedback_id.id, metodo = "GET", funcao = "read", cognito = true }
    get_metrics    = { recurso = aws_api_gateway_resource.metrics.id, metodo = "GET", funcao = "read", cognito = true }
  }
}

resource "aws_api_gateway_method" "rota" {
  for_each         = local.rotas
  rest_api_id      = aws_api_gateway_rest_api.api.id
  resource_id      = each.value.recurso
  http_method      = each.value.metodo
  authorization    = each.value.cognito ? "COGNITO_USER_POOLS" : "NONE"
  authorizer_id    = each.value.cognito ? aws_api_gateway_authorizer.cognito.id : null
  api_key_required = !each.value.cognito # ingestão pública usa API Key (usage plan)

  request_validator_id = each.key == "post_feedbacks" ? aws_api_gateway_request_validator.corpo.id : null
  request_models       = each.key == "post_feedbacks" ? { "application/json" = aws_api_gateway_model.ingest.name } : null
}

resource "aws_api_gateway_integration" "rota" {
  for_each                = local.rotas
  rest_api_id             = aws_api_gateway_rest_api.api.id
  resource_id             = each.value.recurso
  http_method             = aws_api_gateway_method.rota[each.key].http_method
  integration_http_method = "POST"
  type                    = "AWS_PROXY"
  uri                     = aws_lambda_function.this[each.value.funcao].invoke_arn
}

resource "aws_lambda_permission" "apigw" {
  for_each      = toset(["ingest", "read"])
  statement_id  = "AllowAPIGateway"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.this[each.key].function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_api_gateway_rest_api.api.execution_arn}/*/*"
}

resource "aws_api_gateway_deployment" "api" {
  rest_api_id = aws_api_gateway_rest_api.api.id

  triggers = {
    redeploy = sha1(jsonencode([
      aws_api_gateway_method.rota,
      aws_api_gateway_integration.rota,
      aws_api_gateway_integration.cors,
      aws_api_gateway_integration_response.cors,
      aws_api_gateway_gateway_response.cors,
      aws_api_gateway_model.ingest.schema,
    ]))
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_api_gateway_stage" "prod" {
  rest_api_id   = aws_api_gateway_rest_api.api.id
  deployment_id = aws_api_gateway_deployment.api.id
  stage_name    = "prod"
}

resource "aws_api_gateway_method_settings" "limites" {
  rest_api_id = aws_api_gateway_rest_api.api.id
  stage_name  = aws_api_gateway_stage.prod.stage_name
  method_path = "*/*"
  settings {
    throttling_rate_limit  = var.throttle_rate
    throttling_burst_limit = var.throttle_burst
  }
}

# API Key de sandbox + usage plan (taxa e cota por chave)
resource "aws_api_gateway_api_key" "sandbox" {
  name    = "${var.nome}-sandbox"
  enabled = true
}

resource "aws_api_gateway_usage_plan" "padrao" {
  name = "${var.nome}-padrao"

  api_stages {
    api_id = aws_api_gateway_rest_api.api.id
    stage  = aws_api_gateway_stage.prod.stage_name
  }

  throttle_settings {
    rate_limit  = var.throttle_rate
    burst_limit = var.throttle_burst
  }

  quota_settings {
    limit  = var.quota_diaria
    period = "DAY"
  }
}

resource "aws_api_gateway_usage_plan_key" "sandbox" {
  key_id        = aws_api_gateway_api_key.sandbox.id
  key_type      = "API_KEY"
  usage_plan_id = aws_api_gateway_usage_plan.padrao.id
}
