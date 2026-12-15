output "cloudfront_url" {
  description = "URL pública HTTPS del frontend Lucra"
  value       = "https://${aws_cloudfront_distribution.web.domain_name}"
}

output "api_url" {
  description = "URL base de API Gateway HTTP v2"
  value       = aws_apigatewayv2_api.http.api_endpoint
}

output "datalake_bucket" {
  description = "Bucket S3 Data Lake (raw/quarantine/curated)"
  value       = aws_s3_bucket.datalake.bucket
}

output "web_bucket" {
  description = "Bucket S3 del frontend"
  value       = aws_s3_bucket.web.bucket
}

output "cloudfront_distribution_id" {
  description = "ID de distribución CloudFront para invalidación"
  value       = aws_cloudfront_distribution.web.id
}

output "step_functions_arn" {
  description = "ARN de la máquina de estados Step Functions"
  value       = aws_sfn_state_machine.audit_pipeline.arn
}

output "dynamodb_table" {
  description = "Tabla DynamoDB de corridas"
  value       = aws_dynamodb_table.runs.name
}

output "sns_alerts_topic_arn" {
  description = "ARN del tópico Amazon SNS para alertas de fuga crítica"
  value       = aws_sns_topic.margin_alerts.arn
}

output "ops_alerts_topic_arn" {
  description = "ARN del tópico Amazon SNS para alarmas operativas de CloudWatch"
  value       = aws_sns_topic.ops_alerts.arn
}

output "cloudwatch_dashboard_name" {
  description = "Nombre del dashboard de observabilidad en Amazon CloudWatch"
  value       = aws_cloudwatch_dashboard.observability.dashboard_name
}
