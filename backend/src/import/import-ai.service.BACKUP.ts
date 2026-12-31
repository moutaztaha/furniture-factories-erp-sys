import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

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
}

@Injectable()
export class ImportAiService {
  private readonly logger = new Logger(ImportAiService.name);
  private cachedModels?: { fetchedAt: number; ids: string[] };

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  getBaseUrl(): string {
    return this.configService.get<string>('LM_STUDIO_BASE_URL') || 'http://127.0.0.1:1234/v1';
  }

  async getConfiguration() {
    const modelIds = await this.fetchModelIds().catch(() => []);
    return {
      endpoint: this.getBaseUrl(),
      reachable: modelIds.length > 0,
      understandingModel: this.pickUnderstandingModel(modelIds),
      structuringModel: this.pickStructuringModel(modelIds),
    };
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
    } = options;

    const modelIds = await this.fetchModelIds();
    const model = modelPreference === 'understanding'
      ? this.pickUnderstandingModel(modelIds)
      : this.pickStructuringModel(modelIds);

    let lastError: unknown;

    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      const startedAt = Date.now();
      try {
        const response = await this.executeChatCompletion(model, messages, timeoutMs, maxTokens);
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
        this.logger.warn(`LM Studio ${purpose} attempt ${attempt} failed: ${message}`);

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
      `LM Studio is unavailable for ${purpose}. ${lastError instanceof Error ? lastError.message : String(lastError)}`,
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
  ): Promise<string> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(`${this.getBaseUrl()}/chat/completions`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Connection': 'close'
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          max_tokens: maxTokens,
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'ai_response',
              strict: false,
              schema: {
                type: 'object',
                additionalProperties: true,
              },
            },
          },
          messages: [
            {
              role: 'system',
              content: 'You are a JSON-only assistant. Always respond with valid JSON. No markdown, no explanation.',
            },
            ...messages,
          ],
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`LM Studio responded with ${response.status}: ${text}`);
      }

      const payload = await response.json() as {
        choices?: Array<{ message?: { content?: string } }>;
      };

      const content = payload.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error('LM Studio returned an empty completion');
      }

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

    const response = await fetch(`${this.getBaseUrl()}/models`);
    if (!response.ok) {
      throw new Error(`Unable to list LM Studio models (${response.status})`);
    }

    const payload = await response.json() as { data?: Array<{ id?: string }> };
    const ids = (payload.data || []).map((model) => model.id).filter((id): id is string => Boolean(id));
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
    await this.prisma.aiRequestLog.create({
      data: {
        tenantId: params.tenantId,
        importSessionId: params.importSessionId || null,
        baseUrl: this.getBaseUrl(),
        model: params.model,
        purpose: params.purpose,
        prompt: params.prompt,
        response: params.response,
        status: params.status,
        durationMs: params.durationMs,
        errorMessage: params.errorMessage,
      },
    });
  }
}
