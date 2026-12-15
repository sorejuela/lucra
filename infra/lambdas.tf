data "archive_file" "backend_zip" {
  type        = "zip"
  source_dir  = "${path.module}/../backend"
  output_path = "${path.module}/build/backend.zip"
  excludes = [
    "tests",
    "tests/**",
    "local_server.py",
    "__pycache__",
    "**/__pycache__/**",
    "**/*.pyc",
  ]
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# --- Rol IAM 1: ETL & Analítica (S3 + DynamoDB + CloudWatch) ---
resource "aws_iam_role" "etl_analytics" {
  name               = "${var.project_name}-etl-analytics-role-${random_id.suffix.hex}"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy" "etl_analytics" {
  name = "etl-analytics-least-privilege"
  role = aws_iam_role.etl_analytics.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:ListBucket"]
        Resource = [aws_s3_bucket.datalake.arn, "${aws_s3_bucket.datalake.arn}/*"]
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"]
        Resource = [aws_dynamodb_table.runs.arn]
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = ["arn:aws:logs:${var.aws_region}:*:log-group:/aws/lambda/${var.project_name}-*:*"]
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

# --- Rol IAM 2: Brief Bedrock (DynamoDB + Bedrock Converse + CloudWatch) ---
resource "aws_iam_role" "brief_bedrock" {
  name               = "${var.project_name}-brief-bedrock-role-${random_id.suffix.hex}"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy" "brief_bedrock" {
  name = "brief-bedrock-least-privilege"
  role = aws_iam_role.brief_bedrock.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem"]
        Resource = [aws_dynamodb_table.runs.arn]
      },
      {
        Effect = "Allow"
        Action = ["bedrock:InvokeModel"]
        Resource = [
          "arn:aws:bedrock:*::foundation-model/amazon.nova-*",
          "arn:aws:bedrock:*:*:inference-profile/us.amazon.nova-*"
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = ["arn:aws:logs:${var.aws_region}:*:log-group:/aws/lambda/${var.project_name}-*:*"]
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

# --- Rol IAM 3: API Gateway Handler (S3 + DynamoDB + Step Functions) ---
resource "aws_iam_role" "api" {
  name               = "${var.project_name}-api-role-${random_id.suffix.hex}"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

resource "aws_iam_role_policy" "api" {
  name = "api-least-privilege"
  role = aws_iam_role.api.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:ListBucket"]
        Resource = [aws_s3_bucket.datalake.arn, "${aws_s3_bucket.datalake.arn}/*"]
      },
      {
        Effect   = "Allow"
        Action   = ["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:Query"]
        Resource = [aws_dynamodb_table.runs.arn]
      },
      {
        Effect   = "Allow"
        Action   = ["states:StartExecution", "states:DescribeExecution"]
        Resource = [aws_sfn_state_machine.audit_pipeline.arn]
      },
      {
        Effect = "Allow"
        Action = ["bedrock:InvokeModel"]
        Resource = [
          "arn:aws:bedrock:*::foundation-model/amazon.nova-*",
          "arn:aws:bedrock:*:*:inference-profile/us.amazon.nova-*"
        ]
      },
      {
        Effect   = "Allow"
        Action   = ["logs:CreateLogStream", "logs:PutLogEvents"]
        Resource = ["arn:aws:logs:${var.aws_region}:*:log-group:/aws/lambda/${var.project_name}-*:*"]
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

# --- CloudWatch Log Groups (retención 7 días) ---
resource "aws_cloudwatch_log_group" "etl_quality" {
  name              = "/aws/lambda/${var.project_name}-etl-quality"
  retention_in_days = 7
}

resource "aws_cloudwatch_log_group" "analytics_engine" {
  name              = "/aws/lambda/${var.project_name}-analytics-engine"
  retention_in_days = 7
}

resource "aws_cloudwatch_log_group" "brief_bedrock" {
  name              = "/aws/lambda/${var.project_name}-brief-bedrock"
  retention_in_days = 7
}

resource "aws_cloudwatch_log_group" "api" {
  name              = "/aws/lambda/${var.project_name}-api"
  retention_in_days = 7
}

# --- 4 Funciones AWS Lambda (Python 3.14 / Graviton arm64) ---
resource "aws_lambda_function" "etl_quality" {
  function_name    = "${var.project_name}-etl-quality"
  role             = aws_iam_role.etl_analytics.arn
  handler          = "handlers.etl_quality.handler"
  runtime          = var.lambda_runtime
  architectures    = ["arm64"]
  memory_size      = 512
  timeout          = 30
  filename         = data.archive_file.backend_zip.output_path
  source_code_hash = data.archive_file.backend_zip.output_base64sha256

  tracing_config {
    mode = "Active"
  }

  environment {
    variables = {
      DATALAKE_BUCKET  = aws_s3_bucket.datalake.bucket
      RUNS_TABLE       = aws_dynamodb_table.runs.name
      LUCRA_LOCAL_MODE = "0"
    }
  }

  depends_on = [aws_cloudwatch_log_group.etl_quality]
}

resource "aws_lambda_function" "analytics_engine" {
  function_name    = "${var.project_name}-analytics-engine"
  role             = aws_iam_role.etl_analytics.arn
  handler          = "handlers.analytics_engine.handler"
  runtime          = var.lambda_runtime
  architectures    = ["arm64"]
  memory_size      = 512
  timeout          = 60
  filename         = data.archive_file.backend_zip.output_path
  source_code_hash = data.archive_file.backend_zip.output_base64sha256

  tracing_config {
    mode = "Active"
  }

  environment {
    variables = {
      DATALAKE_BUCKET  = aws_s3_bucket.datalake.bucket
      RUNS_TABLE       = aws_dynamodb_table.runs.name
      ENABLE_BEDROCK   = var.enable_bedrock
      LUCRA_LOCAL_MODE = "0"
    }
  }

  depends_on = [aws_cloudwatch_log_group.analytics_engine]
}

resource "aws_lambda_function" "brief_bedrock" {
  function_name    = "${var.project_name}-brief-bedrock"
  role             = aws_iam_role.brief_bedrock.arn
  handler          = "handlers.brief_bedrock.handler"
  runtime          = var.lambda_runtime
  architectures    = ["arm64"]
  memory_size      = 512
  timeout          = 60
  filename         = data.archive_file.backend_zip.output_path
  source_code_hash = data.archive_file.backend_zip.output_base64sha256

  tracing_config {
    mode = "Active"
  }

  environment {
    variables = {
      RUNS_TABLE       = aws_dynamodb_table.runs.name
      BEDROCK_MODEL_ID = var.bedrock_model_id
      ENABLE_BEDROCK   = var.enable_bedrock
      LUCRA_LOCAL_MODE = "0"
    }
  }

  depends_on = [aws_cloudwatch_log_group.brief_bedrock]
}

resource "aws_lambda_function" "api" {
  function_name    = "${var.project_name}-api"
  role             = aws_iam_role.api.arn
  handler          = "handlers.api.handler"
  runtime          = var.lambda_runtime
  architectures    = ["arm64"]
  memory_size      = 512
  timeout          = 30
  filename         = data.archive_file.backend_zip.output_path
  source_code_hash = data.archive_file.backend_zip.output_base64sha256

  tracing_config {
    mode = "Active"
  }

  environment {
    variables = {
      DATALAKE_BUCKET    = aws_s3_bucket.datalake.bucket
      RUNS_TABLE         = aws_dynamodb_table.runs.name
      STEP_FUNCTIONS_ARN = aws_sfn_state_machine.audit_pipeline.arn
      ALLOWED_ORIGINS    = "https://${aws_cloudfront_distribution.web.domain_name},http://localhost:5173,http://127.0.0.1:5173"
      BEDROCK_MODEL_ID   = var.bedrock_model_id
      ENABLE_BEDROCK     = var.enable_bedrock
      LUCRA_LOCAL_MODE   = "0"
    }
  }

  depends_on = [aws_cloudwatch_log_group.api]
}
