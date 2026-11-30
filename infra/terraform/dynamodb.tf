# Tabela única (single-table design). Ver docs: PK = EMPRESA#<id>, SK = METADATA | USUARIO# | FEEDBACK# | ALERTA# | IDEMP#
resource "aws_dynamodb_table" "feedbly" {
  name         = var.nome
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "PK"
  range_key    = "SK"

  attribute {
    name = "PK"
    type = "S"
  }
  attribute {
    name = "SK"
    type = "S"
  }

  ttl {
    attribute_name = "ttl" # marcadores de idempotência expiram em 24 h
    enabled        = true
  }
}

# Dados de demonstração (sandbox): empresa "demo" e vínculo da API Key de teste com ela.
resource "aws_dynamodb_table_item" "empresa_demo" {
  table_name = aws_dynamodb_table.feedbly.name
  hash_key   = "PK"
  range_key  = "SK"
  item = jsonencode({
    PK             = { S = "EMPRESA#demo" }
    SK             = { S = "METADATA" }
    tipo           = { S = "empresa" }
    nome           = { S = "Empresa Demo" }
    limiarUrgencia = { N = "8" }
  })
}

resource "aws_dynamodb_table_item" "apikey_demo" {
  table_name = aws_dynamodb_table.feedbly.name
  hash_key   = "PK"
  range_key  = "SK"
  item = jsonencode({
    PK        = { S = "APIKEY#${aws_api_gateway_api_key.sandbox.id}" }
    SK        = { S = "METADATA" }
    tipo      = { S = "apikey" }
    empresaId = { S = "demo" }
  })
}
