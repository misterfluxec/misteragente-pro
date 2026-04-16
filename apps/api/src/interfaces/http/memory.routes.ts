// apps/api/src/interfaces/http/memory.routes.ts
import { Hono } from 'hono'
import { MemoryRepository, FactInput } from '@/infra/repositories/memory.repository'

interface TenantContext { tenantId: string }

export const createMemoryRoutes = (memoryRepo: MemoryRepository) => {
  const router = new Hono<{ Variables: { tenantContext: TenantContext } }>()
  
  router.use('*', async (c, next) => {
    const tenantId = c.req.param('id') || c.req.header('x-tenant-id')
    if (!tenantId) return c.json({ success: false, error: 'Tenant ID required' }, 400)
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(tenantId)) {
      return c.json({ success: false, error: 'Invalid tenant ID format' }, 400)
    }
    c.set('tenantContext', { tenantId })
    await next()
  })
  
  // GET / - Listar hechos
  router.get('/', async (c) => {
    const { tenantId } = c.get('tenantContext')
    const category = c.req.query('category')
    const limit = Math.min(parseInt(c.req.query('limit') || '50'), 100)
    const offset = Math.max(parseInt(c.req.query('offset') || '0'), 0)
    try {
      const facts = await memoryRepo.listFacts(tenantId, { category, limit, offset })
      return c.json({ success: true, data: { facts, pagination: { limit, offset } } })
    } catch (error) {
      console.error('❌ Error listing facts:', error)
      return c.json({ success: false, error: 'Failed to list facts' }, 500)
    }
  })
  
  // GET /:key - Obtener hecho específico
  router.get('/:key', async (c) => {
    const { tenantId } = c.get('tenantContext')
    const factKey = c.req.param('key')
    try {
      const fact = await memoryRepo.getFact(tenantId, factKey)
      if (!fact) return c.json({ success: false, error: 'Fact not found' }, 404)
      return c.json({ success: true, data: { fact } })
    } catch (error) {
      console.error('❌ Error getting fact:', error)
      return c.json({ success: false, error: 'Failed to get fact' }, 500)
    }
  })
  
  // POST / - Crear/actualizar hecho
  router.post('/', async (c) => {
    const { tenantId } = c.get('tenantContext')
    try {
      const body = await c.req.json() as FactInput
      const created = await memoryRepo.upsertFact(tenantId, body)
      return c.json({ success: true, data: { fact: created } }, 201)
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return c.json({ 
          success: false, 
          error: 'Validation error',
          details: error.errors.map((e: any) => ({ field: e.path.join('.'), message: e.message }))
        }, 400)
      }
      console.error('❌ Error upserting fact:', error)
      return c.json({ success: false, error: 'Failed to save fact' }, 500)
    }
  })
  
  // DELETE /:key - Soft delete
  router.delete('/:key', async (c) => {
    const { tenantId } = c.get('tenantContext')
    const factKey = c.req.param('key')
    try {
      const deleted = await memoryRepo.deleteFact(tenantId, factKey)
      if (!deleted) return c.json({ success: false, error: 'Fact not found or already deleted' }, 404)
      return c.json({ success: true, message: 'Fact deleted successfully' })
    } catch (error) {
      console.error('❌ Error deleting fact:', error)
      return c.json({ success: false, error: 'Failed to delete fact' }, 500)
    }
  })
  
  return router
}