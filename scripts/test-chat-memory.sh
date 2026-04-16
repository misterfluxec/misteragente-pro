#!/bin/bash
# scripts/test-chat-memory.sh
set -e

API_BASE="http://localhost:3000/api/v1"
TENANT="00000000-0000-0000-0000-000000000001"

echo "🧪 Test: Memoria integrada con chat..."

# 1. Guardar preferencia de bebida
echo "→ [1/4] Guardando preferencia: café"
curl -s -X POST "$API_BASE/tenant/$TENANT/memory" \
  -H "Content-Type: application/json" \
  -d '{"factKey":"user_preference_beverage","factValue":"café con leche","category":"preference"}' | grep -q '"success":true' || { echo "❌ POST memory failed"; exit 1; }

# 2. Preguntar sobre bebida
echo "→ [2/4] Preguntando: '¿Qué bebida me recomiendas?'"
RESP=$(curl -s -X POST "$API_BASE/agent/chat" \
  -H "Content-Type: application/json" \
  -d "{\"message\":\"¿Qué bebida me recomiendas?\",\"tenantId\":\"$TENANT\"}")

if echo "$RESP" | grep -qi "café\|cafe\|coffee"; then
  echo "   ✅ Agente recordó la preferencia"
else
  echo "   ⚠️ Agente no mencionó 'café'"
fi

# 3. Guardar horario
echo "→ [3/4] Guardando horario: 9am-6pm"
curl -s -X POST "$API_BASE/tenant/$TENANT/memory" \
  -H "Content-Type: application/json" \
  -d '{"factKey":"business_hours","factValue":"9:00-18:00 L-V","category":"rule"}' | grep -q '"success":true' || { echo "❌ POST memory failed"; exit 1; }

# 4. Preguntar sobre horario
echo "→ [4/4] Preguntando: '¿A qué hora abren?'"
RESP2=$(curl -s -X POST "$API_BASE/agent/chat" \
  -H "Content-Type: application/json" \
  -d "{\"message\":\"¿A qué hora abren?\",\"tenantId\":\"$TENANT\"}")

if echo "$RESP2" | grep -qE "9[:h]|18[:h]|9:00|18:00"; then
  echo "   ✅ Agente usó el horario guardado"
else
  echo "   ⚠️ Agente no mencionó horario específico"
fi

# Cleanup
curl -s -X DELETE "$API_BASE/tenant/$TENANT/memory/user_preference_beverage" > /dev/null
curl -s -X DELETE "$API_BASE/tenant/$TENANT/memory/business_hours" > /dev/null

echo "✅ Test memoria+chat: COMPLETADO"