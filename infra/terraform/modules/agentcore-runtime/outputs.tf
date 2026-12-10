output "agent_runtime_arn" {
  description = "ARN to pass to InvokeAgentRuntime."
  value       = aws_bedrockagentcore_agent_runtime.this.agent_runtime_arn
}

output "agent_runtime_id" {
  description = "Runtime ID."
  value       = aws_bedrockagentcore_agent_runtime.this.agent_runtime_id
}

output "agent_runtime_version" {
  description = "Version created by the latest image or configuration change."
  value       = aws_bedrockagentcore_agent_runtime.this.agent_runtime_version
}

output "endpoint_name" {
  description = "Qualifier to pass to InvokeAgentRuntime (DEFAULT when no managed endpoint)."
  value       = var.endpoint_name == null ? "DEFAULT" : aws_bedrockagentcore_agent_runtime_endpoint.this[0].name
}

output "endpoint_arn" {
  description = "Managed endpoint ARN, or null."
  value       = var.endpoint_name == null ? null : aws_bedrockagentcore_agent_runtime_endpoint.this[0].agent_runtime_endpoint_arn
}

output "execution_role_arn" {
  description = "IAM role the runtime assumes."
  value       = aws_iam_role.runtime.arn
}
