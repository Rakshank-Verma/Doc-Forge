#!/usr/bin/env bash
# Fires 30 requests at once. The demo tenant allows 5/second with bursts of 10,
# so you should see about 10 "200" responses and the rest "429 Too Many Requests".
set -euo pipefail

API="${API:-http://localhost:3000}"
API_KEY="${API_KEY:-df_demo_key_change_me}"

for _ in $(seq 1 30); do
  curl -s -o /dev/null -w "%{http_code}\n" "$API/v1/usage" -H "x-api-key: $API_KEY" &
done | sort | uniq -c
wait
