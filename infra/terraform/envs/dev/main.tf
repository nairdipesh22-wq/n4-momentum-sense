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

# App state (reviews, feedback, manual signals, run pointers, reasoning cache) in one
# single-table design, used by recommendation/store.py when NXT24_STORE=dynamodb.
resource "aws_dynamodb_table" "app_state" {
  name         = "nxt24-momentum-sense-${var.environment}"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  attribute {
    name = "gsi1pk"
    type = "S"
  }

  attribute {
    name = "gsi1sk"
    type = "S"
  }

  # Newest-first listings: decision history, manual signals, latest run.
  global_secondary_index {
    name            = "gsi1"
    projection_type = "ALL"

    key_schema {
      attribute_name = "gsi1pk"
      key_type       = "HASH"
    }

    key_schema {
      attribute_name = "gsi1sk"
      key_type       = "RANGE"
    }
  }

  # Reasoning-cache entries set expires_at (epoch seconds) and are removed automatically.
  ttl {
    attribute_name = "expires_at"
    enabled        = true
  }

  point_in_time_recovery {
    enabled = true
  }

  server_side_encryption {
    enabled = true
  }

  deletion_protection_enabled = var.environment != "dev"
}

data "aws_caller_identity" "current" {}

# Full replay results (about 5 KB per offer) are too large to keep growing inside one
# DynamoDB item (400 KB limit), so each run is stored here and indexed in app_state.
resource "aws_s3_bucket" "runs" {
  bucket        = "nxt24-momentum-sense-${var.environment}-${data.aws_caller_identity.current.account_id}-${var.region}"
  force_destroy = var.environment == "dev"
}

resource "aws_s3_bucket_public_access_block" "runs" {
  bucket                  = aws_s3_bucket.runs.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "runs" {
  bucket = aws_s3_bucket.runs.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "runs" {
  bucket = aws_s3_bucket.runs.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "runs" {
  bucket = aws_s3_bucket.runs.id
  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

# --- Web app: FastAPI on ECS Fargate + React on S3, behind one CloudFront URL --------
#
# Browser -> CloudFront (basic auth) -+- /*                      -> S3 (React build)
#                                     +- /api/* /health /docs ... -> ALB -> Fargate (FastAPI)
#                                                                    -> AgentCore, DynamoDB, S3

locals {
  web_name      = "nxt24-momentum-sense-${var.environment}"
  api_image_tag = coalesce(var.api_image_tag, var.image_tag)
  dataset_dir   = "/tmp/dataset"
}

data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}

resource "aws_ecr_repository" "api" {
  name                 = "nxt24/momentum-sense-api-${var.environment}"
  image_tag_mutability = "IMMUTABLE"
  force_delete         = var.environment == "dev"

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }
}

resource "aws_ecr_lifecycle_policy" "api" {
  repository = aws_ecr_repository.api.name
  policy     = aws_ecr_lifecycle_policy.agent.policy
}

resource "random_password" "site" {
  length  = 20
  special = false
}

resource "random_password" "origin_verify" {
  length  = 40
  special = false
}

data "aws_iam_policy_document" "api_task" {
  statement {
    sid       = "InvokeRecommendationAgent"
    actions   = ["bedrock-agentcore:InvokeAgentRuntime"]
    resources = [module.recommendation_runtime.agent_runtime_arn, "${module.recommendation_runtime.agent_runtime_arn}/*"]
  }

  statement {
    sid = "AppState"
    actions = [
      "dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem",
      "dynamodb:Query", "dynamodb:BatchGetItem", "dynamodb:BatchWriteItem", "dynamodb:DescribeTable",
    ]
    resources = [aws_dynamodb_table.app_state.arn, "${aws_dynamodb_table.app_state.arn}/index/*"]
  }

  statement {
    sid       = "RunResults"
    actions   = ["s3:GetObject", "s3:PutObject"]
    resources = ["${aws_s3_bucket.runs.arn}/runs/*"]
  }

  statement {
    sid       = "DatasetRead"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.runs.arn}/dataset/*"]
  }

  statement {
    sid       = "ListRunsAndDataset"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.runs.arn]
    condition {
      test     = "StringLike"
      variable = "s3:prefix"
      values   = ["runs/*", "dataset/*", "dataset/"]
    }
  }
}

module "api_service" {
  source = "../../modules/api-service"

  name               = local.web_name
  vpc_id             = data.aws_vpc.default.id
  subnet_ids         = data.aws_subnets.default.ids
  image_uri          = "${aws_ecr_repository.api.repository_url}:${local.api_image_tag}"
  ecr_repository_arn = aws_ecr_repository.api.arn
  task_policy_json   = data.aws_iam_policy_document.api_task.json

  origin_verify_value = random_password.origin_verify.result

  environment_variables = {
    AWS_REGION            = var.region
    RECOMMENDATION_ENGINE = "agentcore"
    AGENTCORE_RUNTIME_ARN = module.recommendation_runtime.agent_runtime_arn
    AGENTCORE_QUALIFIER   = module.recommendation_runtime.endpoint_name
    NXT24_STORE           = "dynamodb"
    NXT24_DYNAMODB_TABLE  = aws_dynamodb_table.app_state.name
    NXT24_RUNS_BUCKET     = aws_s3_bucket.runs.bucket
    NXT24_AWS_REGION      = var.region
    NXT24_DATASET_DIR     = local.dataset_dir
    NXT24_DATASET_S3_URI  = "s3://${aws_s3_bucket.runs.bucket}/dataset/"
    LOG_LEVEL             = var.log_level
  }
}

module "frontend_site" {
  source = "../../modules/frontend-site"

  name                   = local.web_name
  bucket_name            = "${local.web_name}-site-${data.aws_caller_identity.current.account_id}-${var.region}"
  api_origin_domain      = module.api_service.alb_dns_name
  origin_verify_value    = random_password.origin_verify.result
  basic_auth_credentials = var.site_auth_enabled ? "${var.site_username}:${random_password.site.result}" : null
}
