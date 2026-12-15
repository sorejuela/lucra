# --- Amazon SNS: Alertas automáticas ante fuga crítica de margen ---
resource "aws_sns_topic" "margin_alerts" {
  name = "${var.project_name}-margin-alerts-${random_id.suffix.hex}"
}

resource "aws_sns_topic_subscription" "margin_alerts_email" {
  count     = local.effective_alert_email != "" ? 1 : 0
  topic_arn = aws_sns_topic.margin_alerts.arn
  protocol  = "email"
  endpoint  = local.effective_alert_email
}

# --- Amazon SNS: Alertas operativas de alarmas CloudWatch ---
resource "aws_sns_topic" "ops_alerts" {
  name = "${var.project_name}-ops-alerts-${random_id.suffix.hex}"
}

resource "aws_sns_topic_subscription" "ops_alerts_email" {
  count     = local.effective_alert_email != "" ? 1 : 0
  topic_arn = aws_sns_topic.ops_alerts.arn
  protocol  = "email"
  endpoint  = local.effective_alert_email
}

# --- 6 Alarmas de Amazon CloudWatch (Lambdas, Step Functions y API Gateway) ---
locals {
  monitored_lambdas = {
    api              = aws_lambda_function.api.function_name
    etl_quality      = aws_lambda_function.etl_quality.function_name
    analytics_engine = aws_lambda_function.analytics_engine.function_name
    brief_bedrock    = aws_lambda_function.brief_bedrock.function_name
  }
}

resource "aws_cloudwatch_metric_alarm" "lambda_errors" {
  for_each            = local.monitored_lambdas
  alarm_name          = "${var.project_name}-lambda-errors-${each.key}"
  alarm_description   = "Dispara si la función Lambda ${each.value} registra errores en un periodo de 5 min"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "Errors"
  namespace           = "AWS/Lambda"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  treat_missing_data  = "notBreaching"

  dimensions = {
    FunctionName = each.value
  }

  alarm_actions = [aws_sns_topic.ops_alerts.arn]
}

resource "aws_cloudwatch_metric_alarm" "sfn_failed" {
  alarm_name          = "${var.project_name}-sfn-executions-failed"
  alarm_description   = "Dispara si alguna ejecución de lucra-audit-pipeline falla en Step Functions"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "ExecutionsFailed"
  namespace           = "AWS/States"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  treat_missing_data  = "notBreaching"

  dimensions = {
    StateMachineArn = aws_sfn_state_machine.audit_pipeline.arn
  }

  alarm_actions = [aws_sns_topic.ops_alerts.arn]
}

resource "aws_cloudwatch_metric_alarm" "api_5xx" {
  alarm_name          = "${var.project_name}-api-5xx-errors"
  alarm_description   = "Dispara si Amazon API Gateway HTTP v2 responde con errores 5xx"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 1
  metric_name         = "5xx"
  namespace           = "AWS/ApiGateway"
  period              = 300
  statistic           = "Sum"
  threshold           = 0
  treat_missing_data  = "notBreaching"

  dimensions = {
    ApiId = aws_apigatewayv2_api.http.id
  }

  alarm_actions = [aws_sns_topic.ops_alerts.arn]
}

# --- Amazon CloudWatch Dashboard: Observabilidad Serverless unificada ---
resource "aws_cloudwatch_dashboard" "observability" {
  dashboard_name = "${var.project_name}-observability"

  dashboard_body = jsonencode({
    widgets = [
      {
        type   = "metric"
        x      = 0
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "AWS Lambda — Invocaciones y Errores"
          region  = var.aws_region
          stat    = "Sum"
          period  = 300
          stacked = false
          metrics = [
            ["AWS/Lambda", "Invocations", "FunctionName", aws_lambda_function.api.function_name, { label = "api Invocations" }],
            [".", "Invocations", ".", aws_lambda_function.etl_quality.function_name, { label = "etl Invocations" }],
            [".", "Invocations", ".", aws_lambda_function.analytics_engine.function_name, { label = "analytics Invocations" }],
            [".", "Invocations", ".", aws_lambda_function.brief_bedrock.function_name, { label = "brief Invocations" }],
            [".", "Errors", ".", aws_lambda_function.api.function_name, { label = "api Errors", color = "#d62728" }],
            [".", "Errors", ".", aws_lambda_function.etl_quality.function_name, { label = "etl Errors", color = "#ff7f0e" }],
            [".", "Errors", ".", aws_lambda_function.analytics_engine.function_name, { label = "analytics Errors", color = "#e377c2" }],
            [".", "Errors", ".", aws_lambda_function.brief_bedrock.function_name, { label = "brief Errors", color = "#8c564b" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 0
        width  = 12
        height = 6
        properties = {
          title   = "AWS Lambda — Latencia promedio (ms)"
          region  = var.aws_region
          stat    = "Average"
          period  = 300
          stacked = false
          metrics = [
            ["AWS/Lambda", "Duration", "FunctionName", aws_lambda_function.api.function_name, { label = "api (ms)" }],
            [".", "Duration", ".", aws_lambda_function.etl_quality.function_name, { label = "etl-quality (ms)" }],
            [".", "Duration", ".", aws_lambda_function.analytics_engine.function_name, { label = "analytics-engine (ms)" }],
            [".", "Duration", ".", aws_lambda_function.brief_bedrock.function_name, { label = "brief-bedrock (ms)" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 0
        y      = 6
        width  = 12
        height = 6
        properties = {
          title   = "AWS Step Functions — lucra-audit-pipeline"
          region  = var.aws_region
          stat    = "Sum"
          period  = 300
          stacked = false
          metrics = [
            ["AWS/States", "ExecutionsStarted", "StateMachineArn", aws_sfn_state_machine.audit_pipeline.arn, { label = "Started" }],
            [".", "ExecutionsSucceeded", ".", aws_sfn_state_machine.audit_pipeline.arn, { label = "Succeeded", color = "#2ca02c" }],
            [".", "ExecutionsFailed", ".", aws_sfn_state_machine.audit_pipeline.arn, { label = "Failed", color = "#d62728" }],
            [".", "ExecutionTime", ".", aws_sfn_state_machine.audit_pipeline.arn, { stat = "Average", label = "Avg Time (ms)", yAxis = "right" }]
          ]
        }
      },
      {
        type   = "metric"
        x      = 12
        y      = 6
        width  = 12
        height = 6
        properties = {
          title   = "Amazon API Gateway HTTP v2 & Amazon SNS Alertas"
          region  = var.aws_region
          stat    = "Sum"
          period  = 300
          stacked = false
          metrics = [
            ["AWS/ApiGateway", "Count", "ApiId", aws_apigatewayv2_api.http.id, { label = "API Requests" }],
            [".", "5xx", ".", aws_apigatewayv2_api.http.id, { label = "API 5xx", color = "#d62728" }],
            [".", "Latency", ".", aws_apigatewayv2_api.http.id, { stat = "Average", label = "API Latency (ms)", yAxis = "right" }],
            ["AWS/SNS", "NumberOfMessagesPublished", "TopicName", aws_sns_topic.margin_alerts.name, { label = "SNS Critical Alerts", color = "#ff7f0e" }]
          ]
        }
      },
      {
        type   = "alarm"
        x      = 0
        y      = 12
        width  = 24
        height = 4
        properties = {
          title = "Estado de Alarmas Operativas (CloudWatch → SNS)"
          alarms = [
            aws_cloudwatch_metric_alarm.lambda_errors["api"].arn,
            aws_cloudwatch_metric_alarm.lambda_errors["etl_quality"].arn,
            aws_cloudwatch_metric_alarm.lambda_errors["analytics_engine"].arn,
            aws_cloudwatch_metric_alarm.lambda_errors["brief_bedrock"].arn,
            aws_cloudwatch_metric_alarm.sfn_failed.arn,
            aws_cloudwatch_metric_alarm.api_5xx.arn
          ]
        }
      }
    ]
  })
}
