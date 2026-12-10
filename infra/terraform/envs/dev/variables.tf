variable "region" {
  description = "AWS region with Bedrock AgentCore Runtime available."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Environment label used in names and tags."
  type        = string
  default     = "dev"
}

variable "image_tag" {
  description = "Tag of the image pushed to the ECR repository (infra/scripts/deploy.sh sets this to the git SHA)."
  type        = string
}

variable "bedrock_model_id" {
  description = "Optional Bedrock model / inference profile ID for AI candidate selection. Null keeps deterministic selection."
  type        = string
  default     = null
}

variable "reasoning_model_id" {
  description = "Bedrock model / inference profile for the reasoning step. Sonnet 5.5 is the strongest Claude model this account may invoke; set null to disable."
  type        = string
  default     = "us.anthropic.claude-sonnet-5-5"
}

variable "log_level" {
  description = "Container log level."
  type        = string
  default     = "INFO"
}

variable "api_image_tag" {
  description = "Tag of the FastAPI image in the API ECR repository. Defaults to image_tag."
  type        = string
  default     = null
}

variable "site_username" {
  description = "Basic-auth user name for the web app. The password is generated; read it with `terraform output -raw site_password`."
  type        = string
  default     = "momentum"
}

variable "site_auth_enabled" {
  description = "Require the basic-auth password at CloudFront. Turn off only for a site with its own login."
  type        = bool
  default     = true
}
