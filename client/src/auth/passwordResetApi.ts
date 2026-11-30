export type PasswordResetErrorCode =
  | 'invalid_email' | 'invalid_password' | 'invalid_token' | 'rate_limited' | 'network' | 'unavailable' | 'csrf';

export class PasswordResetError extends Error {
  constructor(readonly code: PasswordResetErrorCode, message: string) { super(message); this.name = 'PasswordResetError'; }
}

export interface PasswordResetApiOptions {
  basePath?: string;
  fetch?: typeof fetch;
}

const CSRF = /^[A-Za-z0-9_-]{43}$/;
const EMAIL = /^[^\s@]{1,254}@[^\s@]{1,254}$/;

/** Small same-origin client for the password recovery endpoints; secrets never reach the browser. */
export class PasswordResetApi {
  private readonly base: string;
  private readonly requestFetch: typeof fetch;

  constructor(options: PasswordResetApiOptions = {}) {
    this.base = (options.basePath ?? '/api/auth').replace(/\/$/, '');
    this.requestFetch = options.fetch ?? ((...args) => globalThis.fetch(...args));
  }

  private async csrf(): Promise<string> {
    const response = await this.requestFetch(`${this.base}/csrf`, {
      credentials: 'same-origin', cache: 'no-store', redirect: 'error',
    }).catch(() => { throw new PasswordResetError('network', 'The request could not be sent.'); });
    if (!response.ok) throw new PasswordResetError('unavailable', 'The service is temporarily unavailable.');
    const body = await response.json().catch(() => null) as { csrfToken?: unknown } | null;
    if (!body || typeof body.csrfToken !== 'string' || !CSRF.test(body.csrfToken)) throw new PasswordResetError('csrf', 'The request could not be verified.');
    return body.csrfToken;
  }

  async request(email: string): Promise<void> {
    const value = email.trim();
    if (!EMAIL.test(value)) throw new PasswordResetError('invalid_email', 'Enter a valid email address.');
    const token = await this.csrf();
    const response = await this.requestFetch(`${this.base}/forgot-password`, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
      body: JSON.stringify({ email: value }),
    }).catch(() => { throw new PasswordResetError('network', 'The request could not be sent.'); });
    if (response.status === 429) throw new PasswordResetError('rate_limited', 'Too many requests. Try again later.');
    if (!response.ok) throw new PasswordResetError('unavailable', 'The request could not be completed.');
    // The body is generic; nothing about the account is read.
  }

  async reset(token: string, password: string): Promise<void> {
    if (typeof token !== 'string' || !CSRF.test(token)) throw new PasswordResetError('invalid_token', 'This reset link is invalid or has expired.');
    if (typeof password !== 'string' || [...password].length < 8) throw new PasswordResetError('invalid_password', 'Use at least 8 characters.');
    if (new TextEncoder().encode(password).length > 1024) throw new PasswordResetError('invalid_password', 'Use at most 1024 UTF-8 bytes.');
    const csrf = await this.csrf();
    const response = await this.requestFetch(`${this.base}/reset-password`, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ token, password }),
    }).catch(() => { throw new PasswordResetError('network', 'The request could not be sent.'); });
    if (response.status === 429) throw new PasswordResetError('rate_limited', 'Too many requests. Try again later.');
    if (response.status === 400) {
      const body = await response.json().catch(() => null) as { code?: unknown; fields?: unknown } | null;
      if (body?.code === 'INVALID_RESET_TOKEN') throw new PasswordResetError('invalid_token', 'This reset link is invalid or has expired.');
      if (Array.isArray(body?.fields) && body.fields.includes('password')) throw new PasswordResetError('invalid_password', 'Use at least 8 characters.');
    }
    if (!response.ok) throw new PasswordResetError('unavailable', 'The password could not be reset.');
  }
}
