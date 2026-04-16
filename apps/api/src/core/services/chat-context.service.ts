// apps/api/src/core/services/chat-context.service.ts
import { MemoryRepository, FactResponse } from '@/infra/repositories/memory.repository'

export interface ChatContext {
  tenantId: string
  userMessage: string
  sessionId?: string
  relevantFacts: FactResponse[]
  _debug?: {
    factsQueried: string[]
    factsFound: number
    responseTimeMs: number
  }
}

export class ChatContextService {
  constructor(private readonly memoryRepo: MemoryRepository) {}

  async buildContext(tenantId: string, userMessage: string, sessionId?: string): Promise<ChatContext> {
    const start = Date.now()
    
    const categories = ['preference', 'rule', 'context', 'profile']
    const relevantFacts: FactResponse[] = []
    
    for (const category of categories) {
      const facts = await this.memoryRepo.listFacts(tenantId, { 
        category, 
        limit: 5
      })
      relevantFacts.push(...facts)
    }
    
    const keywordMatchers: Record<string, string> = {
      'café': 'user_preference_beverage',
      'coffee': 'user_preference_beverage',
      'hora': 'business_hours',
      'horario': 'business_hours',
      'nombre': 'business_name',
      'empresa': 'business_name',
    }
    
    for (const [keyword, factKey] of Object.entries(keywordMatchers)) {
      if (userMessage.toLowerCase().includes(keyword)) {
        const fact = await this.memoryRepo.getFact(tenantId, factKey)
        if (fact && !relevantFacts.find(f => f.factKey === factKey)) {
          relevantFacts.push(fact)
        }
      }
    }
    
    return {
      tenantId,
      userMessage,
      sessionId,
      relevantFacts,
      _debug: {
        factsQueried: [...categories, ...Object.values(keywordMatchers)],
        factsFound: relevantFacts.length,
        responseTimeMs: Date.now() - start
      }
    }
  }

  formatContextForPrompt(context: ChatContext): string {
    if (context.relevantFacts.length === 0) return ''
    
    const facts = context.relevantFacts
      .map(f => `• ${f.factKey}: ${JSON.stringify(f.factValue)}`)
      .join('\n')
    
    return `\n\n📋 CONTEXTO DEL USUARIO (usar para personalizar respuesta):\n${facts}`
  }

  async extractFactsFromResponse(context: ChatContext, agentResponse: string): Promise<Array<{key: string, value: any, category: string}>> {
    return []
  }
}