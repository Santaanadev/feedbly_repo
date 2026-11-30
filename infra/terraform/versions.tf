terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.60" }
  }

  # Estado remoto em S3 com lock nativo. Valores via: terraform init -backend-config=backend.hcl
  # (veja backend.hcl.example e docs/DEPLOY.md).
  backend "s3" {}
}

provider "aws" {
  region = var.aws_region
  default_tags {
    tags = { Projeto = "Feedbly", GerenciadoPor = "Terraform", Disciplina = "Computacao-em-Nuvem" }
  }
}

# us-east-1 é obrigatória para o certificado usado pelo CloudFront
provider "aws" {
  alias  = "virginia"
  region = "us-east-1"
}

data "aws_caller_identity" "atual" {}
