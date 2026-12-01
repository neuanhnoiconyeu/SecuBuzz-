import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AIHub } from '../AIHub';
import { AI_REMOTE_DISCLOSURE, RemoteAIProvider } from '@/ai/remoteAIProvider';
import type { AISessionConsentScope } from '@/ai/sessionConsent';

type Reply = { status: number; body: unknown } | 'hang';

/** Mocked SecuBuzz AI API behind the real remote provider. Nothing leaves the test. */
function remote(...replies: Reply[]) {
  const queue = [...replies];
  const fetch = jest.fn(async (_url: string, init: RequestInit) => {
    const reply = queue.length > 1 ? queue.shift()! : queue[0]!;
    if (reply === 'hang') {
      return new Promise<Response>((_resolve, reject) => init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    }
    return { status: reply.status, text: async () => JSON.stringify(reply.body) } as unknown as Response;
  });
  return { fetch, provider: new RemoteAIProvider({ getCsrfToken: () => 'csrf-test-token', fetch: fetch as unknown as typeof globalThis.fetch }) };
}
const consentOk: Reply = { status: 200, body: { consentToken: 'v1.payload.mac' } };
const answer = (output: string): Reply => ({ status: 200, body: { output, kind: 'answer' } });
const failure = (status: number, code: string): Reply => ({ status, body: { error: { code, message: 'Server detail that is never shown' } } });

const SCOPE: AISessionConsentScope = {
  userId: 'user-a', sessionVersion: 1, provider: 'gemini', purpose: 'assistant', policyVersion: AI_REMOTE_DISCLOSURE.version,
};

function mount(provider: RemoteAIProvider, scope: AISessionConsentScope = SCOPE) {
  return render(<AIHub active provider={provider} conversationId="conversation-a" entry={null} onReviewDraft={jest.fn()} consentScope={scope} />);
}
function openSummarize(text = 'Maya will share the test results by Thursday.') {
  fireEvent.click(screen.getByRole('button', { name: /^Summarize/ }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Text to work with' }), { target: { value: text } });
}
function ask() { fireEvent.click(screen.getByRole('button', { name: 'Run Summarize' })); }
function chat() { fireEvent.click(screen.getByRole('button', { name: 'Open @Secu' })); }
function typeMessage(value: string) { fireEvent.change(screen.getByRole('textbox', { name: 'Message @Secu' }), { target: { value } }); }
function send() { fireEvent.click(screen.getByRole('button', { name: 'Send to @Secu' })); }
function dialog() { return screen.getByRole('dialog'); }
function allow() { fireEvent.click(within(dialog()).getByRole('button', { name: 'Allow for this session' })); }
function decline() { fireEvent.click(within(dialog()).getByRole('button', { name: 'Not now' })); }

beforeEach(() => window.sessionStorage.clear());
afterEach(() => jest.restoreAllMocks());

test('first use opens one consent dialog with the Gemini disclosure and sends only after Allow', async () => {
  const { fetch, provider } = remote(consentOk, answer('• Maya: share the test results by Thursday.'));
  mount(provider);
  expect(screen.getByText('Connected AI service')).toBeInTheDocument();
  openSummarize();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByText(/consent required before sending/i)).toBeInTheDocument();
  ask();
  expect(within(dialog()).getByText(/Google may use free-tier prompts and responses/i)).toBeInTheDocument();
  expect(within(dialog()).getByText(AI_REMOTE_DISCLOSURE.text)).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  allow();
  const output = await screen.findByRole('region', { name: 'Tool output' });
  expect(within(output).getByText('• Maya: share the test results by Thursday.')).toBeInTheDocument();
  expect(screen.getByText(/allowed for this session/i)).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  // Each request still carries its own server-issued, request-bound consent token.
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/ai/consent', '/api/ai/requests']);
});

test('consecutive @Secu messages send without repeated consent but keep per-request consent tokens', async () => {
  const { fetch, provider } = remote(consentOk, answer('First reply.'), consentOk, answer('Second reply.'));
  mount(provider);
  chat();
  typeMessage('First question');
  send();
  allow();
  await screen.findByText('First reply.');
  typeMessage('Second question');
  send();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await screen.findByText('Second reply.');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/ai/consent', '/api/ai/requests', '/api/ai/consent', '/api/ai/requests']);
});

test('Enter triggers the consent flow while Shift+Enter neither sends nor opens it', () => {
  const { fetch, provider } = remote(consentOk, answer('x'));
  mount(provider);
  chat();
  const input = screen.getByRole('textbox', { name: 'Message @Secu' });
  fireEvent.change(input, { target: { value: 'Hello there' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(dialog()).toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  decline();
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Message @Secu' }), { key: 'Enter', shiftKey: true });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
});

test('declining sends nothing and the next attempt can review consent again', () => {
  const { fetch, provider } = remote(consentOk, answer('never'));
  mount(provider);
  openSummarize();
  ask();
  decline();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.getByText(/not allowed/i)).toBeInTheDocument();
  ask();
  expect(dialog()).toBeInTheDocument();
});

test('revoking consent returns to the required state and the next send asks again', async () => {
  const { provider } = remote(consentOk, answer('Done.'), consentOk, answer('Again.'));
  mount(provider);
  openSummarize();
  ask();
  allow();
  await screen.findByText('Done.');
  fireEvent.click(screen.getByRole('button', { name: 'Revoke consent' }));
  expect(screen.getByText(/consent required before sending/i)).toBeInTheDocument();
  ask();
  expect(dialog()).toBeInTheDocument();
  allow();
  await screen.findByText('Again.');
});

test('Reset chat invalidates the session grant', async () => {
  const { provider } = remote(consentOk, answer('Hello!'));
  mount(provider);
  chat();
  typeMessage('Hi');
  send();
  allow();
  await screen.findByText('Hello!');
  fireEvent.click(screen.getByRole('button', { name: 'Reset chat' }));
  expect(screen.getByText(/consent required before sending/i)).toBeInTheDocument();
  typeMessage('Hello again');
  send();
  expect(dialog()).toBeInTheDocument();
});

test('a new session version (logout/account switch/session rotation) does not inherit consent', async () => {
  const { provider } = remote(consentOk, answer('Done.'));
  const view = mount(provider);
  openSummarize();
  ask();
  allow();
  await screen.findByText('Done.');
  expect(screen.getByText(/allowed for this session/i)).toBeInTheDocument();
  view.rerender(<AIHub active provider={provider} conversationId="conversation-a" entry={null} onReviewDraft={jest.fn()}
    consentScope={{ ...SCOPE, sessionVersion: 2 }} />);
  await waitFor(() => expect(screen.getByText(/consent required before sending/i)).toBeInTheDocument());
});

test('an expired/revoked backend session (AI_AUTH_REQUIRED) clears the client grant', async () => {
  const { provider } = remote(consentOk, failure(401, 'AI_AUTH_REQUIRED'));
  mount(provider);
  openSummarize();
  ask();
  allow();
  await screen.findByRole('alert');
  await waitFor(() => expect(screen.getByText(/consent required before sending/i)).toBeInTheDocument());
});

test('retry reuses the session grant without another dialog and gets a fresh consent token', async () => {
  const { fetch, provider } = remote(consentOk, failure(503, 'AI_PROVIDER_UNAVAILABLE'), consentOk, answer('Recovered result.'));
  mount(provider);
  openSummarize();
  ask();
  allow();
  const retry = await within(await screen.findByRole('alert')).findByRole('button', { name: 'Retry request' });
  expect(retry).toBeEnabled();
  fireEvent.click(retry);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  await screen.findByText('Recovered result.');
  expect(fetch.mock.calls.map(([url]) => url)).toEqual(['/api/ai/consent', '/api/ai/requests', '/api/ai/consent', '/api/ai/requests']);
});

test.each([
  ['AI_DAILY_QUOTA_EXHAUSTED', 429, '@Secu has reached its free AI usage limit.', false],
  ['AI_RATE_LIMITED', 429, '@Secu is receiving too many requests. Wait a moment, then try again.', true],
  ['AI_PROVIDER_UNAVAILABLE', 503, '@Secu is temporarily unavailable.', true],
  ['AI_PRIVACY_RESTRICTED', 403, "This content cannot be sent to the current AI provider because of SecuBuzz's privacy restrictions.", false],
  ['AI_AUTH_REQUIRED', 401, 'Sign in again to use @Secu.', false],
  ['AI_DISABLED', 503, '@Secu is not connected yet. AI tools are unavailable in this session.', false],
  ['AI_PROVIDER_REJECTED', 422, '@Secu couldn’t process this text. Try rephrasing it.', false],
  ['AI_TIMEOUT', 504, 'This request took too long. You can try again.', true],
] as const)('shows %s as a fixed, safe message', async (code, status, message, canRetry) => {
  const { provider } = remote(consentOk, failure(status, code));
  mount(provider);
  openSummarize();
  ask();
  allow();
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent(message);
  expect(alert).not.toHaveTextContent('Server detail');
  expect(within(alert).queryByRole('button', { name: 'Retry request' }) !== null).toBe(canRetry);
  expect(screen.queryByRole('region', { name: 'Tool output' })).not.toBeInTheDocument();
});

test('cancelling aborts the backend request and keeps the text', async () => {
  const { fetch, provider } = remote(consentOk, 'hang');
  mount(provider);
  openSummarize('Keep this text.');
  ask();
  allow();
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel request' }));
  expect(fetch.mock.calls[1]![1].signal!.aborted).toBe(true);
  expect(screen.getByText('Request cancelled. Your text is still here.')).toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Text to work with' })).toHaveValue('Keep this text.');
});
