resource "aws_cognito_user_pool" "gestores" {
  name                     = "${var.nome}-gestores"
  auto_verified_attributes = ["email"]
  username_attributes      = ["email"]

  password_policy {
    minimum_length    = 10
    require_lowercase = true
    require_uppercase = true
    require_numbers   = true
    require_symbols   = false
  }

  # O tenant do gestor. Imutável: só o administrador define na criação do usuário.
  schema {
    name                     = "empresaId"
    attribute_data_type      = "String"
    developer_only_attribute = false
    mutable                  = false
    required                 = false
    string_attribute_constraints {
      min_length = 1
      max_length = 64
    }
  }
}

resource "aws_cognito_user_pool_client" "dashboard" {
  name            = "${var.nome}-dashboard"
  user_pool_id    = aws_cognito_user_pool.gestores.id
  generate_secret = false

  explicit_auth_flows = ["ALLOW_USER_PASSWORD_AUTH", "ALLOW_USER_SRP_AUTH", "ALLOW_REFRESH_TOKEN_AUTH"]

  # O cliente não pode escrever o empresaId; só ler (vai no ID token como custom:empresaId).
  read_attributes  = ["email", "custom:empresaId"]
  write_attributes = ["email"]
}
