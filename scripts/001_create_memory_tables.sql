-- scripts/001_create_memory_tables.sql
-- ============================================================================
-- MISTERAGENTE PRO - Memoria Multi-Tenant (FINAL v1.13.3)
-- Ejecutar: psql -h 192.168.254.3 -p 5433 -U mister_admin -d misteragente -f 001_create_memory_tables.sql
-- ============================================================================

-- Habilitar extensión para UUIDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── Tabla principal: Hechos memorizados por tenant ─────────────────────
CREATE TABLE IF NOT EXISTS tenant_facts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL,
  fact_key TEXT NOT NULL,
  fact_value JSONB NOT NULL,
  confidence REAL DEFAULT 1.0 CHECK (confidence >= 0 AND confidence <= 1),
  source TEXT DEFAULT 'conversation' CHECK (source IN ('conversation', 'tool_call', 'import', 'manual')),
  category TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(tenant_id, fact_key)
);

-- ── Índices corregidos: CREATE INDEX explícito ─────────────────────────
CREATE INDEX IF NOT EXISTS idx_facts_tenant_active ON tenant_facts (tenant_id, is_active) WHERE is_active = TRUE;
CREATE INDEX IF NOT EXISTS idx_facts_tenant_key ON tenant_facts (tenant_id, fact_key);
CREATE INDEX IF NOT EXISTS idx_facts_category ON tenant_facts (tenant_id, category) WHERE category IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_facts_expires ON tenant_facts (expires_at) WHERE expires_at IS NOT NULL;

-- ── Trigger: Actualizar updated_at automáticamente ───────────────────
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_facts_updated_at ON tenant_facts;
CREATE TRIGGER update_facts_updated_at 
  BEFORE UPDATE ON tenant_facts 
  FOR EACH ROW 
  EXECUTE FUNCTION update_updated_at_column();

-- ── Confirmación ─────────────────────────────────────────────────────
DO $$
BEGIN
  RAISE NOTICE '✅ Tablas de memoria multi-tenant creadas exitosamente (v1.13.3)';
END $$;