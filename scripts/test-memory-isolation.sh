#!/bin/bash
# scripts/test-memory-isolation.sh - v1.13.3
set -e

API_BASE="http://localhost:3000/api/v1/tenant"
TENANT_A="00000000-0000-0000-0000-000000000001"
TENANT_B="00000000-0000-0000-0000-000000000002"
FACT_KEY="isolation_test_$(date +%s)"

echo "🧪 Test aislamiento multi-tenant..."

# 1. POST Tenant A
curl -s -X POST "$API_BASE/$TENANT_A/memory" -H "Content-Type: application/json" \
  -d "{\"factKey\":\"$FACT_KEY\",\"factValue\":{\"secret\":\"a\"},\"category\":\"test\"}" | grep -q '"success":true' || { echo "❌ POST failed"; exit 1; }

# 2. GET Tenant A (debe funcionar)
curl -s "$API_BASE/$TENANT_A/memory/$FACT_KEY" | grep -q '"success":true' || { echo "❌ GET A failed"; exit 1; }

# 3. GET Tenant B (debe fallar con 404)
STATUS=$(curl -s -o /dev/null -w "%{http_code}" "$API_BASE/$TENANT_B/memory/$FACT_KEY")
[ "$STATUS" = "404" ] || { echo "❌ Aislamiento falló: Tenant B accedió a datos de A (HTTP $STATUS)"; exit 1; }

# 4. Cleanup
curl -s -X DELETE "$API_BASE/$TENANT_A/memory/$FACT_KEY" > /dev/null

echo "✅ Test aislamiento: PASADO"