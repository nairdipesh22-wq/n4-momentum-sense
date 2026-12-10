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
# single-table design. Not wired into the app yet; see infra/README.md.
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
