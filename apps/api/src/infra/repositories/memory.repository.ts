// apps/api/src/infra/repositories/memory.repository.ts
import { z } from 'zod'
import { Pool } from 'pg'

export const factSchema = z.object({
  factKey: z.string().min(1).max(100),
  factValue: z.unknown(),
  confidence: z.number().min(0).max(1).optional().default(1),
  source: z.enum(['conversation', 'tool_call', 'import', 'manual']).optional().default('conversation'),
  category: z.string().max(50).optional(),
  expiresAt: z.string().datetime().optional(),
})

export type FactInput = z.infer<typeof factSchema>

export interface FactResponse {
  id: string
  tenantId: string
  factKey: string
  factValue: any
  confidence: number
  source: string
  category?: string
  isActive: boolean
  expiresAt?: string
  createdAt: string
  updatedAt: string
}

export class MemoryRepository {
  constructor(private readonly pool: Pool) {}

  async upsertFact(tenantId: string, input: FactInput): Promise<FactResponse> {
    const validated = factSchema.parse(input)
    
    // Convert to JSON string - pg driver will handle it properly when we cast
    const factValueStr = JSON.stringify(validated.factValue)
    
    const query = `
      INSERT INTO tenant_facts 
        (tenant_id, fact_key, fact_value, confidence, source, category, expires_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (tenant_id, fact_key) 
      DO UPDATE SET 
        fact_value = EXCLUDED.fact_value,
        confidence = EXCLUDED.confidence,
        source = EXCLUDED.source,
        category = EXCLUDED.category,
        expires_at = EXCLUDED.expires_at,
        updated_at = NOW()
      RETURNING id, tenant_id, fact_key, fact_value, confidence, source, category,
                is_active, expires_at, created_at, updated_at
    `
    
    const result = await this.pool.query(query, [
      tenantId,
      validated.factKey,
      factValueStr,  // pg handles JSON string automatically for jsonb columns
      validated.confidence,
      validated.source,
      validated.category,
      validated.expiresAt || null
    ])
    return this.mapRowToFact(result.rows[0])
  }

  async getFact(tenantId: string, factKey: string): Promise<FactResponse | null> {
    const query = `
      SELECT id, tenant_id, fact_key, fact_value, confidence, source, category,
             is_active, expires_at, created_at, updated_at
      FROM tenant_facts
      WHERE tenant_id = $1 AND fact_key = $2 AND is_active = TRUE
        AND (expires_at IS NULL OR expires_at > NOW())
    `
    const result = await this.pool.query(query, [tenantId, factKey])
    return result.rows[0] ? this.mapRowToFact(result.rows[0]) : null
  }

  async listFacts(
    tenantId: string, 
    options: { category?: string; limit?: number; offset?: number } = {}
  ): Promise<FactResponse[]> {
    const { category, limit = 50, offset = 0 } = options
    let query = `
      SELECT id, tenant_id, fact_key, fact_value, confidence, source, category,
             is_active, expires_at, created_at, updated_at
      FROM tenant_facts
      WHERE tenant_id = $1 AND is_active = TRUE
        AND (expires_at IS NULL OR expires_at > NOW())
    `
    const params: any[] = [tenantId]
    let paramIndex = 2
    if (category) {
      query += ` AND category = $${paramIndex++}`
      params.push(category)
    }
    query += ` ORDER BY updated_at DESC LIMIT $${paramIndex++} OFFSET $${paramIndex++}`
    params.push(limit, offset)
    const result = await this.pool.query(query, params)
    return result.rows.map(row => this.mapRowToFact(row))
  }

  async deleteFact(tenantId: string, factKey: string): Promise<boolean> {
    const query = `
      UPDATE tenant_facts 
      SET is_active = FALSE, updated_at = NOW()
      WHERE tenant_id = $1 AND fact_key = $2 AND is_active = TRUE
      RETURNING id
    `
    const result = await this.pool.query(query, [tenantId, factKey])
    return result.rowCount !== null && result.rowCount > 0
  }

  private mapRowToFact(row: any): FactResponse {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      factKey: row.fact_key,
      factValue: row.fact_value,
      confidence: row.confidence,
      source: row.source,
      category: row.category,
      isActive: row.is_active,
      expiresAt: row.expires_at?.toISOString(),
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
    }
  }
}