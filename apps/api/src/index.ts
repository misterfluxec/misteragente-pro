// apps/api/src/index.ts
import 'dotenv/config'
import path from 'path'
import { config } from 'dotenv'
config({ path: path.resolve('./', '.env.local') })

import { serve } from '@hono/node-server'
import { Hono } from 'hono'
import { logger } from 'hono/logger'
import { cors } from 'hono/cors'
import { z } from 'zod'
import { Pool } from 'pg'

import { MemoryRepository } from '@/infra/repositories/memory.repository'
import { createMemoryRoutes } from '@/interfaces/http/memory.routes'
import { ChatContextService } from '@/core/services/chat-context.service'

const app = new Hono()
app.use('*', logger())
app.use('*', cors())

const dbPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: parseInt(process.env.DB_POOL_MAX || '10'),
  min: parseInt(process.env.DB_POOL_MIN || '2'),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
})
dbPool.on('error', (err) => console.error('❌ PostgreSQL pool error:', err))

const memoryRepo = new MemoryRepository(dbPool)
const chatContextService = new ChatContextService(memoryRepo)

app.route('/api/v1/tenant/:id/memory', createMemoryRoutes(memoryRepo))

// Health checks
app.get('/health', (c) => c.json({ 
  status: 'ok', 
  service: 'misteragente-api', 
  version: '1.13.3',
  timestamp: new Date().toISOString(), 
  uptime: process.uptime() 
}))

app.get('/health/services', async (c) => {
  const checks: Record<string, boolean> = { postgres: false, ollama: false, redis: false }
  try { await dbPool.query('SELECT 1'); checks.postgres = true } catch {}
  try { await fetch(`${process.env.OLLAMA_HOST}/api/version`, { signal: AbortSignal.timeout(3000) }); checks.ollama = true } catch {}
  const allOk = Object.values(checks).every(v => v)
  return c.json({ 
    status: allOk ? 'ok' : 'degraded', 
    services: checks, 
    timestamp: new Date().toISOString() 
  }, allOk ? 200 : 503)
})

// Chat endpoint with memory integration
const chatRequestSchema = z.object({
  message: z.string().min(1).max(2000),
  tenantId: z.string().uuid().optional(),
  sessionId: z.string().optional()
})

app.post('/api/v1/agent/chat', async (c) => {
  try {
    const body = await c.req.json()
    const validated = chatRequestSchema.parse(body)
    const tenantId = validated.tenantId || 'anonymous'
    
    // 1. Build enriched context with memory
    const context = await chatContextService.buildContext(
      tenantId, 
      validated.message, 
      validated.sessionId
    )
    
    // 2. Format prompt for LLM with context injected
    const basePrompt = validated.message
    const enrichedPrompt = basePrompt + chatContextService.formatContextForPrompt(context)
    
    // 3. Call LLM with fallback
    const llmResponse = await callLLMWithFallback(enrichedPrompt, {
      tenantId,
      model: process.env.DEFAULT_LOCAL_MODEL || 'qwen2.5:7b-instruct',
      ollamaHost: process.env.OLLAMA_HOST
    })
    
    // 5. Respond to client
    return c.json({
      success: true,
      data: {
        response: llmResponse,
        model: process.env.DEFAULT_LOCAL_MODEL || 'qwen2.5:7b-instruct',
        timestamp: new Date().toISOString(),
        context: {
          factsUsed: context.relevantFacts.length,
          sessionId: validated.sessionId
        },
        _meta: process.env.LOG_LEVEL === 'debug' ? {
          tenantId,
          factsRetrieved: context.relevantFacts.map(f => f.factKey),
          responseTimeMs: context._debug?.responseTimeMs
        } : undefined
      }
    })
    
  } catch (error: any) {
    if (error instanceof z.ZodError) {
      return c.json({ 
        success: false, 
        error: 'Validation error',
        details: error.errors.map((e: any) => ({ field: e.path.join('.'), message: e.message }))
      }, 400)
    }
    if (error instanceof SyntaxError) return c.json({ success: false, error: 'Invalid JSON' }, 400)
    console.error('❌ Chat error:', error)
    return c.json({ success: false, error: 'Internal server error' }, 500)
  }
})

// Helper: LLM with fallback local→cloud
async function callLLMWithFallback(prompt: string, config: {
  tenantId: string
  model: string
  ollamaHost?: string
}): Promise<string> {
  if (config.ollamaHost) {
    try {
      const res = await fetch(`${config.ollamaHost}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: config.model,
          prompt: prompt,
          stream: false,
          options: { temperature: 0.2, num_predict: 512 }
        }),
        signal: AbortSignal.timeout(15000)
      })
      if (res.ok) {
        const data = await res.json()
        return data.response?.trim() || 'No pude generar una respuesta.'
      }
    } catch (err) {
      console.warn('⚠️ Ollama local failed, trying fallback...', err)
    }
  }
  
  return `🤖 (Modo local no disponible) Entendí: "${prompt}". Para respuestas avanzadas, configura un modelo cloud.`
}

app.notFound((c) => c.json({ error: 'Not found', path: c.req.path }, 404))
app.onError((err, c) => { console.error('❌ Global error:', err); return c.json({ error: 'Internal error' }, 500) })

const PORT = Number(process.env.PORT) || 3000
const HOST = process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'
console.log(`🚀 MisterAgente API v1.13.3 | http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`)

process.on('SIGINT', async () => { console.log('\n🛑 Shutting down...'); await dbPool.end(); process.exit(0) })
serve({ fetch: app.fetch, port: PORT, hostname: HOST })