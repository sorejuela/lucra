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

echo "Sincronizando assets con caché inmutable -> s3://${WEB_BUCKET}/assets"
aws s3 sync "${FRONTEND_DIR}/dist/assets" "s3://${WEB_BUCKET}/assets" \
  --delete \
  --cache-control "public, max-age=31536000, immutable"

echo "Subiendo favicon y index.html -> s3://${WEB_BUCKET}/"
if [ -f "${FRONTEND_DIR}/dist/favicon.svg" ]; then
  aws s3 cp "${FRONTEND_DIR}/dist/favicon.svg" "s3://${WEB_BUCKET}/favicon.svg" \
    --content-type "image/svg+xml" \
    --cache-control "public, max-age=86400"
fi
aws s3 cp "${FRONTEND_DIR}/dist/index.html" "s3://${WEB_BUCKET}/index.html" \
  --cache-control "no-cache, no-store, must-revalidate"

echo "Invalidando caché CloudFront (${CF_DIST_ID})"
aws cloudfront create-invalidation --distribution-id "${CF_DIST_ID}" --paths "/*" >/dev/null

echo "Frontend publicado en: ${CF_URL}"
