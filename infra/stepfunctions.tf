resource "aws_cloudwatch_log_group" "sfn" {
  name              = "/aws/vendedlogs/states/${var.project_name}-audit-pipeline"
  retention_in_days = 7
}

data "aws_iam_policy_document" "sfn_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["states.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "sfn" {
  name               = "${var.project_name}-sfn-role-${random_id.suffix.hex}"
  assume_role_policy = data.aws_iam_policy_document.sfn_assume.json
}

resource "aws_iam_role_policy" "sfn" {
  name = "sfn-invoke-lambdas-and-logs"
  role = aws_iam_role.sfn.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["sns:Publish"]
        Resource = [aws_sns_topic.margin_alerts.arn]
      },
      {
        Effect = "Allow"
        Action = ["lambda:InvokeFunction"]
        Resource = [
          aws_lambda_function.etl_quality.arn,
          aws_lambda_function.analytics_engine.arn,
          aws_lambda_function.brief_bedrock.arn
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["sns:Publish"]
        Resource = [aws_sns_topic.margin_alerts.arn]
      },
      {
        Effect = "Allow"
        Action = [
          "logs:CreateLogDelivery",
          "logs:GetLogDelivery",
          "logs:UpdateLogDelivery",
          "logs:DeleteLogDelivery",
          "logs:ListLogDeliveries",
          "logs:PutResourcePolicy",
          "logs:DescribeResourcePolicies",
          "logs:DescribeLogGroups"
        ]
        Resource = ["*"]
      },
      {
        Effect = "Allow"
        Action = [
          "xray:PutTraceSegments",
          "xray:PutTelemetryRecords",
          "xray:GetSamplingRules",
          "xray:GetSamplingTargets"
        ]
        Resource = ["*"]
      }
    ]
  })
}

resource "aws_sfn_state_machine" "audit_pipeline" {
  name     = "${var.project_name}-audit-pipeline"
  role_arn = aws_iam_role.sfn.arn

  logging_configuration {
    log_destination        = "${aws_cloudwatch_log_group.sfn.arn}:*"
    include_execution_data = true
    level                  = "ERROR"
  }

  tracing_configuration {
    enabled = true
  }

  definition = jsonencode({
    Comment = "Lucra: Pipeline serverless de auditoría de margen neto real"
    StartAt = "ValidateAndClean"
    States = {
      ValidateAndClean = {
        Type       = "Task"
        Resource   = aws_lambda_function.etl_quality.arn
        ResultPath = "$.etl"
        Retry = [
          {
            ErrorEquals     = ["Lambda.ServiceException", "Lambda.AWSLambdaException", "Lambda.SdkClientException"]
            IntervalSeconds = 2
            MaxAttempts     = 2
            BackoffRate     = 2.0
          }
        ]
        Catch = [
          {
            ErrorEquals = ["States.ALL"]
            ResultPath  = "$.error"
            Next        = "MarkFailed"
          }
        ]
        Parameters = {
          "run_id.$"        = "$.run_id"
          "execution_arn.$" = "$$.Execution.Id"
        }
        Next = "AnalyzeMargins"
      }

      AnalyzeMargins = {
        Type       = "Task"
        Resource   = aws_lambda_function.analytics_engine.arn
        ResultPath = "$.analytics"
        Retry = [
          {
            ErrorEquals     = ["Lambda.ServiceException", "Lambda.AWSLambdaException", "Lambda.SdkClientException"]
            IntervalSeconds = 2
            MaxAttempts     = 2
            BackoffRate     = 2.0
          }
        ]
        Catch = [
          {
            ErrorEquals = ["States.ALL"]
            ResultPath  = "$.error"
            Next        = "MarkFailed"
          }
        ]
        Parameters = {
          "run_id.$"          = "$.run_id"
          "clean_stage_key.$" = "$.etl.clean_stage_key"
          "quarantine_key.$"  = "$.etl.quarantine_key"
        }
        Next = "GenerateExecutiveBrief"
      }

      GenerateExecutiveBrief = {
        Type       = "Task"
        Resource   = aws_lambda_function.brief_bedrock.arn
        ResultPath = "$.brief"
        Retry = [
          {
            ErrorEquals     = ["Lambda.ServiceException", "Lambda.AWSLambdaException", "Lambda.SdkClientException"]
            IntervalSeconds = 2
            MaxAttempts     = 2
            BackoffRate     = 2.0
          }
        ]
        Catch = [
          {
            ErrorEquals = ["States.ALL"]
            ResultPath  = "$.error"
            Next        = "MarkFailed"
          }
        ]
        Parameters = {
          "run_id.$"        = "$.run_id"
          "execution_arn.$" = "$$.Execution.Id"
        }
        Next = "CheckCriticalLeakage"
      }

      CheckCriticalLeakage = {
        Type = "Choice"
        Choices = [
          {
            Variable                 = "$.brief.total_margin_leakage"
            NumericGreaterThanEquals = 5000
            Next                     = "PublishMarginAlert"
          }
        ]
        Default = "AuditComplete"
      }

      PublishMarginAlert = {
        Type       = "Task"
        Resource   = "arn:aws:states:::sns:publish"
        ResultPath = "$.alert"
        Parameters = {
          TopicArn    = aws_sns_topic.margin_alerts.arn
          Subject     = "Lucra Alert: Fuga critica de margen detectada"
          "Message.$" = "States.Format('Lucra detecto fugas criticas en {} ({}): {} SKUs pierden {} USD netos. Recuperable inmediato: {} USD/mes.', $.run_id, $.brief.label, $.brief.leaking_skus_count, $.brief.total_margin_leakage, $.brief.recoverable_monthly_usd)"
        }
        Catch = [
          {
            ErrorEquals = ["States.ALL"]
            ResultPath  = "$.alert_error"
            Next        = "AuditComplete"
          }
        ]
        Next = "AuditComplete"
      }

      AuditComplete = {
        Type = "Pass"
        End  = true
      }

      MarkFailed = {
        Type     = "Task"
        Resource = aws_lambda_function.brief_bedrock.arn
        Parameters = {
          "run_id.$" = "$.run_id"
          "action"   = "MARK_FAILED"
          "error.$"  = "$.error"
        }
        End = true
      }
    }
  })
}
