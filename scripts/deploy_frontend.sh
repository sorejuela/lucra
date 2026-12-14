#!/usr/bin/env bash
set -euo pipefail

export AWS_REGION="${AWS_REGION:-us-east-1}"
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
INFRA_DIR="${ROOT_DIR}/infra"
FRONTEND_DIR="${ROOT_DIR}/frontend"

API_URL="$(terraform -chdir="${INFRA_DIR}" output -raw api_url)"
WEB_BUCKET="$(terraform -chdir="${INFRA_DIR}" output -raw web_bucket)"
CF_DIST_ID="$(terraform -chdir="${INFRA_DIR}" output -raw cloudfront_distribution_id)"
CF_URL="$(terraform -chdir="${INFRA_DIR}" output -raw cloudfront_url)"

echo "Compilando frontend con VITE_API_URL=${API_URL}"
cd "${FRONTEND_DIR}"
VITE_API_URL="${API_URL}" npm run build

echo "Sincronizando dist/ -> s3://${WEB_BUCKET}"
aws s3 sync "${FRONTEND_DIR}/dist" "s3://${WEB_BUCKET}" --delete

echo "Invalidando caché CloudFront (${CF_DIST_ID})"
aws cloudfront create-invalidation --distribution-id "${CF_DIST_ID}" --paths "/*" >/dev/null

echo "Frontend publicado en: ${CF_URL}"
