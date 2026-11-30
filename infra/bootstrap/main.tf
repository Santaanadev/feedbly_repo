# Executar UMA vez, localmente, com credenciais de administrador:
#   terraform init && terraform apply -var github_repo=Santaanadev/freedbly-repo
terraform {
  required_version = ">= 1.10"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.60" }
  }
}

variable "aws_region" {
  type    = string
  default = "us-east-2"
}

variable "github_repo" {
  description = "dono/repositório, ex.: Santaanadev/freedbly-repo"
  type        = string
}

provider "aws" {
  region = var.aws_region
}

data "aws_caller_identity" "atual" {}

resource "aws_s3_bucket" "tfstate" {
  bucket = "feedbly-tfstate-${data.aws_caller_identity.atual.account_id}"
}

resource "aws_s3_bucket_versioning" "tfstate" {
  bucket = aws_s3_bucket.tfstate.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_public_access_block" "tfstate" {
  bucket                  = aws_s3_bucket.tfstate.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Provedor OIDC do GitHub: o pipeline troca o token do job por credenciais temporárias (sem chave fixa).
resource "aws_iam_openid_connect_provider" "github" {
  url             = "https://token.actions.githubusercontent.com"
  client_id_list  = ["sts.amazonaws.com"]
  thumbprint_list = ["6938fd4d98bab03faadb97b34396831e3780aea1"]
}

data "aws_iam_policy_document" "confianca" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Só a branch main e pull requests DESTE repositório podem assumir a role.
    condition {
      test     = "StringLike"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["repo:${var.github_repo}:ref:refs/heads/main", "repo:${var.github_repo}:pull_request"]
    }
  }
}

resource "aws_iam_role" "deploy" {
  name               = "feedbly-github-deploy"
  assume_role_policy = data.aws_iam_policy_document.confianca.json
}

# Restrita aos serviços usados pelo projeto; IAM limitado a roles/policies com prefixo "feedbly-".
data "aws_iam_policy_document" "deploy" {
  statement {
    actions = [
      "apigateway:*", "lambda:*", "dynamodb:*", "sqs:*", "sns:*", "cognito-idp:*", "s3:*",
      "cloudfront:*", "secretsmanager:*", "logs:*", "cloudwatch:*", "budgets:*",
    ]
    resources = ["*"]
  }
  statement {
    actions = [
      "iam:CreateRole", "iam:DeleteRole", "iam:GetRole", "iam:PassRole", "iam:TagRole", "iam:UntagRole",
      "iam:PutRolePolicy", "iam:DeleteRolePolicy", "iam:GetRolePolicy", "iam:ListRolePolicies",
      "iam:AttachRolePolicy", "iam:DetachRolePolicy", "iam:ListAttachedRolePolicies",
      "iam:ListInstanceProfilesForRole", "iam:UpdateAssumeRolePolicy",
    ]
    resources = ["arn:aws:iam::${data.aws_caller_identity.atual.account_id}:role/feedbly-*"]
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "deploy-feedbly"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}

output "role_arn_para_o_github" {
  value = aws_iam_role.deploy.arn
}

output "bucket_tfstate" {
  value = aws_s3_bucket.tfstate.bucket
}
