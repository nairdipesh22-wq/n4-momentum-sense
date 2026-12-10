variable "name" {
  description = "AgentCore runtime name. Letters, digits and underscores only, starting with a letter (max 48)."
  type        = string

  validation {
    condition     = can(regex("^[a-zA-Z][a-zA-Z0-9_]{0,47}$", var.name))
    error_message = "name must match ^[a-zA-Z][a-zA-Z0-9_]{0,47}$ (no hyphens)."
  }
}

variable "description" {
  description = "Description shown on the runtime."
  type        = string
  default     = null
}

variable "container_image_uri" {
  description = "Full ECR image URI (repository:tag or repository@digest). Must be a linux/arm64 image serving /ping and /invocations on port 8080."
  type        = string
}

variable "ecr_repository_arn" {
  description = "ARN of the ECR repository holding the image. The execution role is granted pull access to it only."
  type        = string
}

variable "environment_variables" {
  description = "Extra environment variables passed to the container."
  type        = map(string)
  default     = {}
}

variable "bedrock_model_id" {
  description = "Optional Bedrock model or inference profile ID (e.g. a Claude cross-region profile). When set, the container uses it to choose among allowed candidates and the role may invoke Bedrock models. Null keeps deterministic selection."
  type        = string
  default     = null
}

variable "reasoning_model_id" {
  description = "Optional Bedrock model or inference profile ID for the reasoning step, which adds a short analyst note to each decision. Null disables it."
  type        = string
  default     = null
}

variable "reasoning_effort" {
  description = "Effort level for the reasoning model: low, medium or high."
  type        = string
  default     = "medium"

  validation {
    condition     = contains(["low", "medium", "high"], var.reasoning_effort)
    error_message = "reasoning_effort must be low, medium or high."
  }
}

variable "network_mode" {
  description = "PUBLIC or VPC."
  type        = string
  default     = "PUBLIC"

  validation {
    condition     = contains(["PUBLIC", "VPC"], var.network_mode)
    error_message = "network_mode must be PUBLIC or VPC."
  }
}

variable "subnet_ids" {
  description = "Subnets for VPC network mode."
  type        = list(string)
  default     = []
}

variable "security_group_ids" {
  description = "Security groups for VPC network mode."
  type        = list(string)
  default     = []
}

variable "idle_session_timeout_seconds" {
  description = "Seconds an idle session is kept before AgentCore stops it."
  type        = number
  default     = 900
}

variable "max_session_lifetime_seconds" {
  description = "Maximum lifetime of a session in seconds."
  type        = number
  default     = 28800
}

variable "jwt_authorizer" {
  description = "Optional inbound JWT authorizer (e.g. Cognito or Okta). Null keeps IAM (SigV4) authorization."
  type = object({
    discovery_url    = string
    allowed_clients  = optional(list(string))
    allowed_audience = optional(list(string))
  })
  default = null
}

variable "endpoint_name" {
  description = "Name of the managed endpoint pointing at the latest runtime version. Null skips the endpoint (callers then use the built-in DEFAULT endpoint)."
  type        = string
  default     = "live"
}

variable "tags" {
  description = "Tags applied to every resource."
  type        = map(string)
  default     = {}
}
