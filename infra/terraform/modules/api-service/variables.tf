variable "name" {
  description = "Prefix for every resource name (letters, digits and hyphens)."
  type        = string
}

variable "vpc_id" {
  description = "VPC for the load balancer and tasks."
  type        = string
}

variable "subnet_ids" {
  description = "Public subnets (at least two AZs). Tasks get public IPs so they reach ECR, Bedrock and S3 without a NAT gateway."
  type        = list(string)
}

variable "image_uri" {
  description = "Full image URI, including tag, of the FastAPI container."
  type        = string
}

variable "ecr_repository_arn" {
  description = "ECR repository the execution role may pull from."
  type        = string
}

variable "container_port" {
  type    = number
  default = 8080
}

variable "cpu" {
  description = "Fargate task CPU units."
  type        = number
  default     = 1024
}

variable "memory" {
  description = "Fargate task memory (MiB)."
  type        = number
  default     = 2048
}

variable "desired_count" {
  type    = number
  default = 1
}

variable "environment_variables" {
  description = "Plain (non-secret) environment for the container."
  type        = map(string)
  default     = {}
}

variable "task_policy_json" {
  description = "IAM policy document granted to the running app (AgentCore, DynamoDB, S3)."
  type        = string
}

variable "origin_verify_header" {
  description = "Header CloudFront adds to every origin request; the load balancer rejects requests without it."
  type        = string
  default     = "X-Origin-Verify"
}

variable "origin_verify_value" {
  description = "Secret value of origin_verify_header."
  type        = string
  sensitive   = true
}

variable "health_check_path" {
  type    = string
  default = "/health"
}

variable "idle_timeout" {
  description = "Load balancer idle timeout (seconds). A first replay with AI notes takes ~25 s."
  type        = number
  default     = 120
}

variable "log_retention_days" {
  type    = number
  default = 14
}
