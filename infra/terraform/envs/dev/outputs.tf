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

output "dynamodb_table_name" {
  value = aws_dynamodb_table.app_state.name
}

output "dynamodb_table_arn" {
  value = aws_dynamodb_table.app_state.arn
}

output "runs_bucket_name" {
  value = aws_s3_bucket.runs.bucket
}

output "api_ecr_repository_url" {
  value = aws_ecr_repository.api.repository_url
}

output "site_url" {
  value = module.frontend_site.url
}

output "site_bucket_name" {
  value = module.frontend_site.bucket_name
}

output "cloudfront_distribution_id" {
  value = module.frontend_site.distribution_id
}

output "ecs_cluster_name" {
  value = module.api_service.cluster_name
}

output "ecs_service_name" {
  value = module.api_service.service_name
}

output "api_log_group" {
  value = module.api_service.log_group_name
}

output "site_username" {
  value = var.site_username
}

output "site_password" {
  value     = random_password.site.result
  sensitive = true
}
