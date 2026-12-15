variable "aws_region" {
  description = "Región AWS de despliegue"
  type        = string
  default     = "us-east-1"
}

variable "project_name" {
  description = "Prefijo de recursos del proyecto Lucra"
  type        = string
  default     = "lucra"
}

variable "lambda_runtime" {
  description = "Runtime Python para AWS Lambda"
  type        = string
  default     = "python3.13"
}

variable "bedrock_model_id" {
  description = "Inference profile / Model ID de Amazon Bedrock"
  type        = string
  default     = "us.amazon.nova-lite-v1:0"
}

variable "enable_bedrock" {
  description = "Habilitar invocación de Amazon Bedrock (1 = sí, 0 = solo fallback)"
  type        = string
  default     = "1"
}

variable "alert_email" {
  description = "Correo opcional para suscripciones SNS (fugas y alarmas) y AWS Budgets"
  type        = string
  default     = ""
}

variable "budget_alert_email" {
  description = "Alias heredado de alert_email para alerta de AWS Budgets ($2 USD)"
  type        = string
  default     = ""
}
