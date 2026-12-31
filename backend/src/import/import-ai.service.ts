import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  Inject,
  forwardRef,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { TrackingGateway } from '../tracking/tracking.gateway';

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

interface SendPromptOptions {
  purpose: string;
  messages: ChatMessage[];
  modelPreference: 'understanding' | 'structuring';
  importSessionId?: string;
  tenantId: string;
  maxRetries?: number;
  timeoutMs?: number;
  maxTokens?: number;
  modelOverride?: string;
  providerOverride?: 'lm_studio' | 'ollama';
  /** Disable chain-of-thought reasoning tokens on thinking models (e.g. Qwen3/3.5, DeepSeek) for fast JSON/translation output. Defaults to true. */
  disableThinking?: boolean;
}

@Injectable()
export class ImportAiService {
  private readonly logger = new Logger(ImportAiService.name);
  private cachedModels?: { fetchedAt: number; ids: string[] };
  private runtimeProvider?: 'lm_studio' | 'ollama';
  private runtimeModel?: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    @Inject(forwardRef(() => TrackingGateway))
    private readonly trackingGateway: TrackingGateway,
  ) {}

  /**
   * Set runtime overrides for provider and model (from UI selection).
   * These take precedence over env vars for the current request.
   */
  setRuntimeOverrides(provider?: 'lm_studio' | 'ollama', model?: string) {
    this.runtimeProvider = provider;
    this.runtimeModel = model || undefined;
    // Clear cached models when provider changes so we fetch fresh list
    this.cachedModels = undefined;
  }

  clearRuntimeOverrides() {
    this.runtimeProvider = undefined;
    this.runtimeModel = undefined;
  }

  getBaseUrl(): string {
    return this.configService.get<string>('LM_STUDIO_BASE_URL') || 'http://127.0.0.1:1234/v1';
  }

  getOllamaUrl(): string {
    return this.configService.get<string>('OLLAMA_BASE_URL') || 'http://127.0.0.1:11434';
  }

  getActiveProvider(): 'lm_studio' | 'ollama' {
    if (this.runtimeProvider) return this.runtimeProvider;
    return (this.configService.get<string>('AI_PROVIDER') || 'lm_studio') as any;
  }

  async getConfiguration() {
    const provider = this.getActiveProvider();
    const modelIds = await this.fetchModelIds().catch(() => []);
    return {
      provider,
      endpoint: provider === 'ollama' ? this.getOllamaUrl() : this.getBaseUrl(),
      reachable: modelIds.length > 0,
      models: modelIds,
      understandingModel: this.runtimeModel || this.pickUnderstandingModel(modelIds),
      structuringModel: this.runtimeModel || this.pickStructuringModel(modelIds),
    };
  }

  /**
   * List all available models from both LM Studio and Ollama.
   * Returns a combined list with provider info.
   */
  async listAllModels(): Promise<Array<{ id: string; provider: 'lm_studio' | 'ollama'; name: string }>> {
    const results: Array<{ id: string; provider: 'lm_studio' | 'ollama'; name: string }> = [];

    // Try LM Studio
    const lmStudioUrl = this.getBaseUrl();
    try {
      this.logger.log(`[listAllModels] Probing LM Studio at ${lmStudioUrl}/models ...`);
      const response = await fetch(`${lmStudioUrl}/models`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        const payload = await response.json() as { data?: Array<{ id?: string }> };
        const count = (payload.data || []).filter(m => m.id).length;
        this.logger.log(`[listAllModels] LM Studio returned ${count} models`);
        for (const m of payload.data || []) {
          if (m.id) results.push({ id: m.id, provider: 'lm_studio', name: m.id });
        }
      } else {
        this.logger.warn(`[listAllModels] LM Studio responded with status ${response.status}`);
      }
    } catch (err: any) {
      this.logger.warn(`[listAllModels] LM Studio unreachable at ${lmStudioUrl}: ${err.message || err}`);
    }

    // Try Ollama
    const ollamaUrl = this.getOllamaUrl();
    try {
      this.logger.log(`[listAllModels] Probing Ollama at ${ollamaUrl}/api/tags ...`);
      const response = await fetch(`${ollamaUrl}/api/tags`, { signal: AbortSignal.timeout(5000) });
      if (response.ok) {
        const payload = await response.json() as { models?: Array<{ name?: string; model?: string }> };
        const count = (payload.models || []).filter(m => m.name || m.model).length;
        this.logger.log(`[listAllModels] Ollama returned ${count} models`);
        for (const m of payload.models || []) {
          const name = m.name || m.model || '';
          if (name) results.push({ id: name, provider: 'ollama', name });
        }
      } else {
        this.logger.warn(`[listAllModels] Ollama responded with status ${response.status}`);
      }
    } catch (err: any) {
      this.logger.warn(`[listAllModels] Ollama unreachable at ${ollamaUrl}: ${err.message || err}`);
    }

    this.logger.log(`[listAllModels] Total models found: ${results.length}`);
    return results;
  }

  async sendPrompt<T>(options: SendPromptOptions): Promise<T> {
    const {
      purpose,
      messages,
      modelPreference,
      importSessionId,
      tenantId,
      maxRetries = 1,
      timeoutMs = modelPreference === 'understanding' ? 300_000 : 240_000,
      maxTokens = modelPreference === 'understanding' ? 1400 : 1800,
      modelOverride,
      providerOverride,
      disableThinking = true,
    } = options;

    const provider = providerOverride || this.getActiveProvider();
    const modelIds = await this.fetchModelIds();
    const model = modelOverride || this.runtimeModel || (modelPreference === 'understanding'
      ? this.pickUnderstandingModel(modelIds)
      : this.pickStructuringModel(modelIds));

    let lastError: unknown;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      const startedAt = Date.now();
      try {
        const response = await this.executeChatCompletion(model, messages, timeoutMs, maxTokens, provider, disableThinking);
        const parsed = this.handleResponse<T>(response);

        await this.logRequest({
          tenantId,
          importSessionId,
          purpose,
          model,
          prompt: JSON.stringify(messages),
          response,
          status: 'SUCCESS',
          durationMs: Date.now() - startedAt,
        });

        return parsed;
      } catch (error) {
        lastError = error;
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`${provider} ${purpose} attempt ${attempt} failed: ${message}`);

        await this.logRequest({
          tenantId,
          importSessionId,
          purpose,
          model,
          prompt: JSON.stringify(messages),
          response: null,
          status: attempt > maxRetries ? 'FAILED' : 'RETRYING',
          durationMs: Date.now() - startedAt,
          errorMessage: message,
        });

        if (attempt > maxRetries) {
          break;
        }
      }
    }

    throw new ServiceUnavailableException(
      `AI (${provider}) is unavailable for ${purpose}. ${lastError instanceof Error ? lastError.message : String(lastError)}`,
    );
  }

  handleResponse<T>(rawResponse: string): T {
    const jsonBlock = this.extractJson(rawResponse);
    return JSON.parse(jsonBlock) as T;
  }

  private async executeChatCompletion(
    model: string,
    messages: ChatMessage[],
    timeoutMs: number,
    maxTokens: number,
    provider: 'lm_studio' | 'ollama' = 'lm_studio',
    disableThinking = true,
  ): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const baseUrl = provider === 'ollama' ? this.getOllamaUrl() : this.getBaseUrl();
      const endpoint = provider === 'ollama'
        ? `${baseUrl}/api/chat`
        : `${baseUrl}/chat/completions`;

      this.logger.log(`[AI Request] → ${provider} | model: ${model} | endpoint: ${endpoint} | timeout: ${timeoutMs}ms | maxTokens: ${maxTokens} | disableThinking: ${disableThinking}`);
      const startTime = Date.now();

      const allMessages = [
        {
          role: 'system' as const,
          content: 'You are a JSON-only assistant. Always respond with valid JSON. No markdown, no explanation.',
        },
        ...messages,
      ];

      const buildPayload = (includeThinkingFlags: boolean) => {
        if (provider === 'ollama') {
          return JSON.stringify({
            model,
            messages: allMessages,
            stream: false,
            ...(includeThinkingFlags && disableThinking ? { think: false } : {}),
            options: { temperature: 0.1, num_predict: maxTokens },
            format: 'json',
          });
        }
        return JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: maxTokens,
          ...(includeThinkingFlags && disableThinking
            ? {
                reasoning_effort: 'none',
                chat_template_kwargs: { enable_thinking: false },
              }
            : {}),
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'ai_response',
              strict: false,
              schema: { type: 'object', additionalProperties: true },
            },
          },
          messages: allMessages,
        });
      };

      let response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Connection': 'close' },
        body: buildPayload(true),
        signal: controller.signal,
      });

      // Fallback cleanly if an older server/model rejects reasoning_effort / chat_template_kwargs / think
      if (!response.ok && response.status === 400 && disableThinking) {
        const errText = await response.text();
        this.logger.warn(`${provider} rejected thinking-control params (400), retrying without them: ${errText.slice(0, 200)}`);
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Connection': 'close' },
          body: buildPayload(false),
          signal: controller.signal,
        });
      }

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`${provider} responded with ${response.status}: ${text}`);
      }

      const payload = await response.json();

      let content: string | undefined;
      if (provider === 'ollama') {
        content = payload.message?.content;
      } else {
        content = payload.choices?.[0]?.message?.content;
      }

      if (!content) {
        throw new Error(`${provider} returned an empty completion`);
      }

      this.logger.log(`[AI Response] ← ${provider} | ${(Date.now() - startTime)}ms | ${content.length} chars`);
      return content;
    } finally {
      clearTimeout(timeout);
    }
  }

  private async fetchModelIds(): Promise<string[]> {
    const now = Date.now();
    if (this.cachedModels && now - this.cachedModels.fetchedAt < 60_000) {
      return this.cachedModels.ids;
    }

    const provider = this.getActiveProvider();
    let ids: string[] = [];

    if (provider === 'ollama') {
      const response = await fetch(`${this.getOllamaUrl()}/api/tags`, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) {
        throw new Error(`Unable to list Ollama models (${response.status})`);
      }
      const payload = await response.json() as { models?: Array<{ name?: string }> };
      ids = (payload.models || []).map(m => m.name).filter((n): n is string => Boolean(n));
    } else {
      const response = await fetch(`${this.getBaseUrl()}/models`, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) {
        throw new Error(`Unable to list LM Studio models (${response.status})`);
      }
      const payload = await response.json() as { data?: Array<{ id?: string }> };
      ids = (payload.data || []).map(m => m.id).filter((id): id is string => Boolean(id));
    }

    this.cachedModels = { fetchedAt: now, ids };
    return ids;
  }

  private pickUnderstandingModel(modelIds: string[]): string {
    return this.pickModel(modelIds, [
      'qwen2.5-14b',
      'qwen2.5 14b',
      'qwen2.5',
      'qwen',
    ]);
  }

  private pickStructuringModel(modelIds: string[]): string {
    return this.pickModel(modelIds, [
      'qwen2.5 coder 14b',
      'qwen2.5-coder-14b',
      'coder',
      'qwen2.5',
      'qwen',
    ]);
  }

  private pickModel(modelIds: string[], preferredTerms: string[]): string {
    if (modelIds.length === 0) {
      throw new Error(`No LM Studio models available at ${this.getBaseUrl()}`);
    }

    for (const term of preferredTerms) {
      const match = modelIds.find((id) => id.toLowerCase().includes(term.toLowerCase()));
      if (match) return match;
    }

    return modelIds[0];
  }

  private extractJson(rawResponse: string): string {
    let trimmed = rawResponse.trim();

    // Strip reasoning/thinking blocks emitted by Qwen3/3.5 / DeepSeek models if present
    trimmed = trimmed.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();

    // Strip markdown formatting fences if present
    trimmed = trimmed.replace(/^```(?:json)?\s*/im, '').replace(/```\s*$/m, '').trim();

    // Helper to fix common LLM JSON syntax mistakes
    const sanitize = (text: string) => text.replace(/,\s*}/g, '}').replace(/,\s*]/g, ']');

    // Try parsing the whole thing first
    try {
      const clean = sanitize(trimmed);
      const parsed = JSON.parse(clean);
      if (Array.isArray(parsed)) {
        this.logger.log('AI returned bare array — wrapping into {final_items: [...]}');
        return `{"final_items":${clean}}`;
      }
      return clean;
    } catch {}

    // Find bounds for objects and arrays
    const objStart = trimmed.indexOf('{');
    const objEnd = trimmed.lastIndexOf('}');
    const arrStart = trimmed.indexOf('[');
    const arrEnd = trimmed.lastIndexOf(']');

    const hasObj = objStart >= 0 && objEnd > objStart;
    const hasArr = arrStart >= 0 && arrEnd > arrStart;

    // Check Array first if it's the outermost container
    if (hasArr && (!hasObj || arrStart < objStart)) {
      const arr = trimmed.slice(arrStart, arrEnd + 1);
      try {
        const clean = sanitize(arr);
        JSON.parse(clean);
        this.logger.log('AI returned embedded bare array — wrapping into {final_items: [...]}');
        return `{"final_items":${clean}}`;
      } catch (e) {
        // Fallthrough to repair
      }
    } 
    // Check Object if it's the outermost container
    else if (hasObj && (!hasArr || objStart < arrStart)) {
      const obj = trimmed.slice(objStart, objEnd + 1);
      try {
        const clean = sanitize(obj);
        JSON.parse(clean);
        return clean;
      } catch (e) {
        // Fallback: If it's multiple comma-separated or newline-separated objects without an array wrapper
        try {
          const withCommas = obj.replace(/}\s*{/g, '},{');
          const clean = sanitize(withCommas);
          const wrapped = `[${clean}]`;
          JSON.parse(wrapped);
          this.logger.log('AI returned unpacked objects — wrapping into {final_items: [...]}');
          return `{"final_items":${wrapped}}`;
        } catch (e2) {
          // Fallthrough to repair
        }
      }
    }

    // Final attempt: Truncated JSON — attempt repair
    const jsonStart = Math.min(
      objStart >= 0 ? objStart : Infinity,
      arrStart >= 0 ? arrStart : Infinity,
    );
    if (jsonStart < Infinity) {
      let partial = trimmed.slice(jsonStart);
      this.logger.warn(`AI response JSON appears truncated (${partial.length} chars). Attempting repair...`);
      partial = this.repairTruncatedJson(partial);
      partial = sanitize(partial);
      try {
        JSON.parse(partial);
        // If it was an array after repair, wrap it
        if (partial.trim().startsWith('[')) {
          return `{"final_items":${partial}}`;
        }
        return partial;
      } catch {
        this.logger.error('JSON repair failed');
      }
    }

    // Log the raw response so we can see what the model actually returned
    this.logger.error(`Raw AI response that failed JSON extraction (${trimmed.length} chars): ${trimmed.slice(0, 500)}`);
    throw new Error('AI response did not contain valid JSON');
  }

  /**
   * Attempt to close any open brackets/braces in truncated JSON so it can be parsed.
   * This rescues partial results rather than losing the entire AI call.
   */
  private repairTruncatedJson(json: string): string {
    // Remove any trailing incomplete value (e.g. `"source": "`)
    let repaired = json.replace(/,\s*"[^"]*"\s*:\s*"?[^"{}\[\]]*$/, '');
    // Also strip a trailing comma
    repaired = repaired.replace(/,\s*$/, '');

    // Count unclosed brackets
    const openBraces = (repaired.match(/\{/g) || []).length;
    const closeBraces = (repaired.match(/\}/g) || []).length;
    const openBrackets = (repaired.match(/\[/g) || []).length;
    const closeBrackets = (repaired.match(/\]/g) || []).length;

    // Close arrays first, then objects
    for (let i = 0; i < openBrackets - closeBrackets; i++) repaired += ']';
    for (let i = 0; i < openBraces - closeBraces; i++) repaired += '}';

    return repaired;
  }

  private async logRequest(params: {
    tenantId: string;
    importSessionId?: string;
    purpose: string;
    model: string;
    prompt: string;
    response: string | null;
    status: string;
    durationMs: number;
    errorMessage?: string;
  }) {
    const record = await this.prisma.aiRequestLog.create({
      data: {
        tenantId: params.tenantId,
        importSessionId: params.importSessionId || null,
        baseUrl: this.getActiveProvider() === 'ollama' ? this.getOllamaUrl() : this.getBaseUrl(),
        model: params.model,
        purpose: params.purpose,
        prompt: params.prompt,
        response: params.response,
        status: params.status,
        durationMs: params.durationMs,
        errorMessage: params.errorMessage,
      },
    });

    // Emit live event via WebSocket
    try {
      this.trackingGateway.emitAiLog(params.tenantId, {
        id: record.id,
        model: params.model,
        purpose: params.purpose,
        status: params.status,
        durationMs: params.durationMs,
        errorMessage: params.errorMessage,
        promptPreview: params.prompt.slice(0, 200),
        responsePreview: params.response?.slice(0, 300) || undefined,
        createdAt: record.createdAt.toISOString(),
      });
    } catch {
      // Non-fatal — don't break import if WS emit fails
    }
  }
}
