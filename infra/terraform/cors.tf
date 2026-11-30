# CORS: o widget e o dashboard são servidos de outra origem (CloudFront ou GitHub Pages).
# O navegador faz um preflight OPTIONS antes do POST/GET; ele é respondido pelo próprio API Gateway.
locals {
  recursos_cors = {
    feedbacks   = aws_api_gateway_resource.feedbacks.id
    feedback_id = aws_api_gateway_resource.feedback_id.id
    metrics     = aws_api_gateway_resource.metrics.id
  }
  cors_cabecalhos = "Content-Type,Authorization,x-api-key"
  cors_metodos    = "GET,POST,OPTIONS"
}

resource "aws_api_gateway_method" "cors" {
  for_each      = local.recursos_cors
  rest_api_id   = aws_api_gateway_rest_api.api.id
  resource_id   = each.value
  http_method   = "OPTIONS"
  authorization = "NONE"
}

resource "aws_api_gateway_integration" "cors" {
  for_each    = local.recursos_cors
  rest_api_id = aws_api_gateway_rest_api.api.id
  resource_id = each.value
  http_method = aws_api_gateway_method.cors[each.key].http_method
  type        = "MOCK"

  request_templates = {
    "application/json" = jsonencode({ statusCode = 200 })
  }
}

resource "aws_api_gateway_method_response" "cors" {
  for_each    = local.recursos_cors
  rest_api_id = aws_api_gateway_rest_api.api.id
  resource_id = each.value
  http_method = aws_api_gateway_method.cors[each.key].http_method
  status_code = "200"

  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = true
    "method.response.header.Access-Control-Allow-Methods" = true
    "method.response.header.Access-Control-Allow-Origin"  = true
  }
}

resource "aws_api_gateway_integration_response" "cors" {
  for_each    = local.recursos_cors
  rest_api_id = aws_api_gateway_rest_api.api.id
  resource_id = each.value
  http_method = aws_api_gateway_method.cors[each.key].http_method
  status_code = aws_api_gateway_method_response.cors[each.key].status_code

  response_parameters = {
    "method.response.header.Access-Control-Allow-Headers" = "'${local.cors_cabecalhos}'"
    "method.response.header.Access-Control-Allow-Methods" = "'${local.cors_metodos}'"
    "method.response.header.Access-Control-Allow-Origin"  = "'*'"
  }

  depends_on = [aws_api_gateway_integration.cors]
}

# Respostas geradas pelo próprio API Gateway (401, 403, 429, 5xx) também precisam do cabeçalho,
# senão o navegador esconde o motivo do erro do widget.
resource "aws_api_gateway_gateway_response" "cors" {
  for_each      = toset(["DEFAULT_4XX", "DEFAULT_5XX"])
  rest_api_id   = aws_api_gateway_rest_api.api.id
  response_type = each.key

  response_parameters = {
    "gatewayresponse.header.Access-Control-Allow-Origin"  = "'*'"
    "gatewayresponse.header.Access-Control-Allow-Headers" = "'${local.cors_cabecalhos}'"
  }
}
