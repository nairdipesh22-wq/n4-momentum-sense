output "ecr_repository_url" {
  value = aws_ecr_repository.agent.repository_url
}

output "agent_runtime_arn" {
  value = module.recommendation_runtime.agent_runtime_arn
}

output "agent_runtime_version" {
  value = module.recommendation_runtime.agent_runtime_version
}

output "endpoint_name" {
  value = module.recommendation_runtime.endpoint_name
}

output "execution_role_arn" {
  value = module.recommendation_runtime.execution_role_arn
}
