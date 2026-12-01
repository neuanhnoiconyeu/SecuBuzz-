import type { AiPrompt } from './prompts.ts';

/** A provider-independent preflight over the complete generated input. */
export interface AiTokenPreflight {
  /** Diagnostic estimate only; never used as the admission debit. */
  readonly estimatedInputTokens: number;
  /** Validated model-specific input count for system instruction and contents. */
  readonly countedInputTokens: number;
  /** Reviewed upper bound used for atomic TPM reservation. */
  readonly reservedInputTokens: number;
}

export interface AiInputTokenCounter {
  countInputTokens(prompt: AiPrompt, signal: AbortSignal): Promise<AiTokenPreflight>;
}

export function parseTokenPreflight(value: unknown, projectTpm: number): AiTokenPreflight | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const item = value as Record<string, unknown>;
  if (Reflect.ownKeys(item).some(key => typeof key !== 'string' || !['estimatedInputTokens', 'countedInputTokens', 'reservedInputTokens'].includes(key))) return null;
  const valid = (n: unknown, min: number) => typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= projectTpm;
  if (!valid(item.estimatedInputTokens, 0) || !valid(item.countedInputTokens, 1) || !valid(item.reservedInputTokens, 1)) return null;
  if ((item.reservedInputTokens as number) < (item.countedInputTokens as number)) return null;
  return item as unknown as AiTokenPreflight;
}

/** Fixed Gemini countTokens endpoint; the key is server-only and the URL never leaves Google. */
import { GEMINI_API_ORIGIN } from './gemini.ts';
import type { AiModel } from './protocol.ts';

export interface GeminiInputTokenCounterOptions {
  readonly model: AiModel;
  readonly apiKey: string;
  readonly timeoutMs: number;
  /** Test seam only; production uses global fetch. */
  readonly fetch?: typeof fetch;
}

const TOKEN_COUNT_MAX_RESPONSE_BYTES = 64 * 1024;
const TOKEN_COUNT_MAX_TOTAL = 100_000_000;

/**
 * Production-capable Gemini countTokens counter. It sends the exact system instruction and user
 * contents used by generateContent and never logs the prompt, response body or API key. A 5% + 16
 * token margin is reserved to cover any tokenizer/provider accounting difference.
 */
export class GeminiInputTokenCounter implements AiInputTokenCounter {
  readonly #model: AiModel;
  readonly #apiKey: string;
  readonly #timeoutMs: number;
  readonly #fetch: typeof fetch;

  constructor(options: GeminiInputTokenCounterOptions) {
    if (!options || typeof options !== 'object') throw new TypeError('GeminiInputTokenCounter options are required.');
    if (typeof options.model !== 'string' || options.model.length === 0) throw new TypeError('model is required.');
    if (typeof options.apiKey !== 'string' || options.apiKey.length === 0) throw new TypeError('apiKey is required.');
    if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 1) throw new TypeError('timeoutMs must be a positive integer.');
    if (options.fetch !== undefined && typeof options.fetch !== 'function') throw new TypeError('fetch must be a function.');
    this.#model = options.model;
    this.#apiKey = options.apiKey;
    this.#timeoutMs = options.timeoutMs;
    this.#fetch = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  async countInputTokens(prompt: AiPrompt, signal: AbortSignal): Promise<AiTokenPreflight> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.#timeoutMs);
    const forward = () => controller.abort();
    if (signal.aborted) controller.abort();
    else signal.addEventListener('abort', forward, { once: true });
    try {
      if (controller.signal.aborted) throw new Error('token_count_cancelled');
      const response = await this.#fetch(
        `${GEMINI_API_ORIGIN}/v1beta/models/${encodeURIComponent(this.#model)}:countTokens`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json', accept: 'application/json', 'x-goog-api-key': this.#apiKey },
          body: JSON.stringify({
            // `models.countTokens` has no top-level systemInstruction field; Google requires the
            // full request (incl. model and system instruction) inside generateContentRequest.
            generateContentRequest: {
              model: `models/${this.#model}`,
              systemInstruction: { parts: [{ text: prompt.systemInstruction }] },
              contents: [{ role: 'user', parts: [{ text: prompt.userText }] }],
            },
          }),
          redirect: 'error',
          signal: controller.signal,
        },
      );
      if (!(response instanceof Response)) throw new Error('token_count_response');
      if (response.status !== 200) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error('token_count_status');
      }
      const declared = Number(response.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > TOKEN_COUNT_MAX_RESPONSE_BYTES) {
        void response.body?.cancel().catch(() => undefined);
        throw new Error('token_count_too_large');
      }
      const text = await response.text();
      if (text.length > TOKEN_COUNT_MAX_RESPONSE_BYTES) throw new Error('token_count_too_large');
      let body: unknown;
      try { body = JSON.parse(text); } catch { throw new Error('token_count_json'); }
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('token_count_shape');
      const total = (body as Record<string, unknown>).totalTokens;
      if (typeof total !== 'number' || !Number.isSafeInteger(total) || total < 1 || total > TOKEN_COUNT_MAX_TOTAL) {
        throw new Error('token_count_total');
      }
      const margin = Math.max(16, Math.ceil(total * 0.05));
      return { estimatedInputTokens: total, countedInputTokens: total, reservedInputTokens: total + margin };
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', forward);
    }
  }
}
