import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';

type ChatParams = Omit<OpenAI.Chat.ChatCompletionCreateParamsNonStreaming, 'model'> & {
  model?: string;
};

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private openai: OpenAI | null = null;
  private groq: OpenAI | null = null;

  constructor(private configService: ConfigService) {
    const openaiKey = this.configService.get<string>('openai.apiKey');
    if (openaiKey) {
      this.openai = new OpenAI({ apiKey: openaiKey });
    }

    const groqKey = this.configService.get<string>('groq.apiKey');
    if (groqKey) {
      this.groq = new OpenAI({
        apiKey: groqKey,
        baseURL: 'https://api.groq.com/openai/v1',
      });
    }

    if (!this.openai && !this.groq) {
      this.logger.warn('GROQ_API_KEY and OPENAI_API_KEY are empty: AI features run in limited mode.');
    }
  }

  isAvailable(): boolean {
    return !!(this.openai || this.groq);
  }

  private probed: { at: number; state: 'online' | 'error' } | null = null;

  /** "Online" means the provider has just answered, not that a key is present. */
  async probe(): Promise<{ state: 'online' | 'error' | 'limited'; provider: string }> {
    const provider = this.activeProvider();
    const client = provider === 'groq' ? this.groq : provider === 'openai' ? this.openai : null;
    if (!client) return { state: 'limited', provider };
    if (!this.probed || Date.now() - this.probed.at > 5 * 60_000) {
      let state: 'online' | 'error' = 'online';
      try {
        await client.models.list({ timeout: 4000, maxRetries: 0 });
      } catch (err) {
        state = 'error';
        this.logger.warn(`AI provider ${provider} is unreachable: ${err instanceof Error ? err.message : err}`);
      }
      this.probed = { at: Date.now(), state };
    }
    return { state: this.probed.state, provider };
  }

  activeProvider(): 'openai' | 'groq' | 'none' {
    const preferred = this.configService.get<string>('ai.provider') ?? 'auto';
    if (preferred === 'groq' && this.groq) return 'groq';
    if (preferred === 'openai' && this.openai) return 'openai';
    if (this.groq && preferred === 'groq') return 'groq';
    if (this.groq && !this.openai) return 'groq';
    if (this.openai) return 'openai';
    if (this.groq) return 'groq';
    return 'none';
  }

  private getOpenAiModel(fast = false): string {
    return fast
      ? 'gpt-4o-mini'
      : (this.configService.get<string>('openai.model') ?? 'gpt-4o');
  }

  private getGroqModel(fast = false): string {
    const main = this.configService.get<string>('groq.model') ?? 'llama-3.3-70b-versatile';
    if (!fast) return main;
    return this.configService.get<string>('groq.modelFast') ?? main;
  }

  async chat(params: ChatParams, fast = false): Promise<OpenAI.Chat.ChatCompletion> {
    const preferred = this.configService.get<string>('ai.provider') ?? 'auto';

    if (preferred === 'groq' && this.groq) {
      return this.callGroq(params, fast);
    }

    if (this.openai && preferred !== 'groq') {
      const request = { ...params, model: params.model ?? this.getOpenAiModel(fast) };
      try {
        return await this.openai.chat.completions.create(request);
      } catch (err) {
        if (this.isQuotaError(err) && this.groq) {
          this.logger.warn('OpenAI quota exceeded — switching to Groq');
          return this.callGroq(params, fast);
        }
        throw err;
      }
    }

    if (this.groq) {
      return this.callGroq(params, fast);
    }

    throw new Error('No LLM configured');
  }

  isQuotaError(err: unknown): boolean {
    const e = err as { status?: number; code?: string; error?: { code?: string } };
    return (
      e?.status === 429 ||
      e?.code === 'insufficient_quota' ||
      e?.error?.code === 'insufficient_quota'
    );
  }

  private async callGroq(params: ChatParams, fast = false): Promise<OpenAI.Chat.ChatCompletion> {
    const groqModel = this.getGroqModel(fast);
    try {
      return await this.groq!.chat.completions.create({ ...params, model: groqModel });
    } catch (err) {
      const fallback = this.configService.get<string>('groq.model') ?? 'llama-3.3-70b-versatile';
      const e = err as { status?: number; code?: string; error?: { code?: string } };
      const missingModel =
        e?.status === 404 || e?.code === 'model_not_found' || e?.error?.code === 'model_not_found';
      if (missingModel && groqModel !== fallback) {
        this.logger.warn(`Groq model ${groqModel} unavailable — retrying with ${fallback}`);
        return this.groq!.chat.completions.create({ ...params, model: fallback });
      }
      throw err;
    }
  }
}
