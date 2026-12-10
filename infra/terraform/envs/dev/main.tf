locals {
  name = "nxt24_recommendation_${var.environment}"
}

resource "aws_ecr_repository" "agent" {
  name                 = "nxt24/recommendation-agent-${var.environment}"
  image_tag_mutability = "IMMUTABLE"
  force_delete         = var.environment == "dev"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "agent" {
  repository = aws_ecr_repository.agent.name
  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the 20 most recent images"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 20
      }
      action = { type = "expire" }
    }]
  })
}

module "recommendation_runtime" {
  source = "../../modules/agentcore-runtime"

  name                = local.name
  description         = "Nxt24 Momentum Sense recommendation stage (${var.environment})"
  container_image_uri = "${aws_ecr_repository.agent.repository_url}:${var.image_tag}"
  ecr_repository_arn  = aws_ecr_repository.agent.arn
  bedrock_model_id    = var.bedrock_model_id
  reasoning_model_id  = var.reasoning_model_id

  environment_variables = {
    LOG_LEVEL = var.log_level
  }
}
