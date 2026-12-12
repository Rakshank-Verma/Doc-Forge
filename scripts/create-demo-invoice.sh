#!/usr/bin/env bash
# Creates an invoice PDF end to end: request -> queue -> worker -> S3 -> download.
# Usage: ./scripts/create-demo-invoice.sh   (with `docker compose up` running)
set -euo pipefail

API="${API:-http://localhost:3000}"
API_KEY="${API_KEY:-df_demo_key_change_me}"

echo "1) Asking DocForge for an invoice PDF..."
RESPONSE=$(curl -s -X POST "$API/v1/documents" \
  -H "x-api-key: $API_KEY" \
  -H "content-type: application/json" \
  -H "idempotency-key: demo-invoice-$(date +%s)" \
  -d '{
        "template": "invoice",
        "data": {
          "invoice_number": "INV-1001",
          "customer_name": "Acme Ltd",
          "date": "2026-12-12",
          "currency": "INR",
          "items": [
            { "name": "API plan (monthly)", "quantity": 1, "price": 4999 },
            { "name": "Extra documents",    "quantity": 3, "price": 250.5 }
          ]
        }
      }')
echo "   $RESPONSE"

DOCUMENT_ID=$(echo "$RESPONSE" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
if [ -z "$DOCUMENT_ID" ]; then
  echo "Request failed."; exit 1
fi

echo "2) Waiting for the PDF worker..."
for _ in $(seq 1 30); do
  STATUS_JSON=$(curl -s "$API/v1/documents/$DOCUMENT_ID" -H "x-api-key: $API_KEY")
  STATUS=$(echo "$STATUS_JSON" | sed -n 's/.*"status":"\([^"]*\)".*/\1/p')
  echo "   status: $STATUS"
  if [ "$STATUS" = "done" ]; then break; fi
  if [ "$STATUS" = "failed" ]; then echo "   $STATUS_JSON"; exit 1; fi
  sleep 1
done

DOWNLOAD_URL=$(echo "$STATUS_JSON" | sed -n 's/.*"downloadUrl":"\([^"]*\)".*/\1/p')
curl -s -o invoice.pdf "$DOWNLOAD_URL"
echo "3) Saved invoice.pdf"
