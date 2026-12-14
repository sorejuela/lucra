resource "random_id" "suffix" {
  byte_length = 4
}

locals {
  datalake_bucket_name = "${var.project_name}-datalake-${random_id.suffix.hex}"
  web_bucket_name      = "${var.project_name}-web-${random_id.suffix.hex}"
  runs_table_name      = "${var.project_name}-runs-${random_id.suffix.hex}"
}

# --- Bucket Data Lake: raw/ + quarantine/ + curated/ ---
resource "aws_s3_bucket" "datalake" {
  bucket        = local.datalake_bucket_name
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "datalake" {
  bucket                  = aws_s3_bucket.datalake.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "datalake" {
  bucket = aws_s3_bucket.datalake.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "datalake" {
  bucket = aws_s3_bucket.datalake.id

  cors_rule {
    allowed_headers = ["*"]
    allowed_methods = ["PUT", "GET", "HEAD"]
    allowed_origins = [
      "https://${aws_cloudfront_distribution.web.domain_name}",
      "http://localhost:5173",
      "http://127.0.0.1:5173",
    ]
    expose_headers  = ["ETag"]
    max_age_seconds = 3600
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "datalake" {
  bucket = aws_s3_bucket.datalake.id

  rule {
    id     = "expire-raw-and-quarantine-30d"
    status = "Enabled"

    filter {
      prefix = "raw/"
    }

    expiration {
      days = 30
    }
  }

  rule {
    id     = "expire-quarantine-30d"
    status = "Enabled"

    filter {
      prefix = "quarantine/"
    }

    expiration {
      days = 30
    }
  }
}

# --- Bucket Web Privado (servido por CloudFront OAC) ---
resource "aws_s3_bucket" "web" {
  bucket        = local.web_bucket_name
  force_destroy = true
}

resource "aws_s3_bucket_public_access_block" "web" {
  bucket                  = aws_s3_bucket.web.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_server_side_encryption_configuration" "web" {
  bucket = aws_s3_bucket.web.id

  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

# --- Tabla DynamoDB Single-Table On-Demand ---
resource "aws_dynamodb_table" "runs" {
  name         = local.runs_table_name
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "PK"
  range_key    = "SK"

  attribute {
    name = "PK"
    type = "S"
  }

  attribute {
    name = "SK"
    type = "S"
  }
}
