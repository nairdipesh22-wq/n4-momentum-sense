locals {
  environment = merge(
    var.environment_variables,
    var.bedrock_model_id == null ? {} : { BEDROCK_MODEL_ID = var.bedrock_model_id },
    var.reasoning_model_id == null ? {} : {
      REASONING_MODEL_ID   = var.reasoning_model_id
      REASONING_EFFORT     = var.reasoning_effort
      REASONING_AWS_REGION = local.region
    },
  )
}

resource "aws_bedrockagentcore_agent_runtime" "this" {
  agent_runtime_name    = var.name
  description           = var.description
  role_arn              = aws_iam_role.runtime.arn
  environment_variables = length(local.environment) == 0 ? null : local.environment

  agent_runtime_artifact {
    container_configuration {
      container_uri = var.container_image_uri
    }
  }

  network_configuration {
    network_mode = var.network_mode

    dynamic "network_mode_config" {
      for_each = var.network_mode == "VPC" ? [1] : []

      content {
        subnets         = var.subnet_ids
        security_groups = var.security_group_ids
      }
    }
  }

  protocol_configuration {
    server_protocol = "HTTP"
  }

  lifecycle_configuration = [{
    idle_runtime_session_timeout = var.idle_session_timeout_seconds
    max_lifetime                 = var.max_session_lifetime_seconds
  }]

  dynamic "authorizer_configuration" {
    for_each = var.jwt_authorizer == null ? [] : [var.jwt_authorizer]

    content {
      custom_jwt_authorizer {
        discovery_url    = authorizer_configuration.value.discovery_url
        allowed_clients  = authorizer_configuration.value.allowed_clients
        allowed_audience = authorizer_configuration.value.allowed_audience
      }
    }
  }

  tags = var.tags

  # The role policy must exist before AgentCore pulls the image.
  depends_on = [aws_iam_role_policy.runtime]

  lifecycle {
    precondition {
      condition     = var.network_mode == "PUBLIC" || (length(var.subnet_ids) > 0 && length(var.security_group_ids) > 0)
      error_message = "VPC network mode needs subnet_ids and security_group_ids."
    }
  }
}

resource "aws_bedrockagentcore_agent_runtime_endpoint" "this" {
  count = var.endpoint_name == null ? 0 : 1

  name                  = var.endpoint_name
  agent_runtime_id      = aws_bedrockagentcore_agent_runtime.this.agent_runtime_id
  agent_runtime_version = aws_bedrockagentcore_agent_runtime.this.agent_runtime_version
  description           = "Tracks the latest ${var.name} runtime version."
  tags                  = var.tags
}
