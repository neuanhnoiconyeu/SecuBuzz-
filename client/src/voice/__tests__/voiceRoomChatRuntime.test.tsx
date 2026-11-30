import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { HttpAuthService } from '@/auth/httpAuthService';
import { VoiceRoomChatPanel } from '@/components/voice/VoiceRoomChatPanel';
import { useVoiceRoomChat } from '../useVoiceRoomChat';
import type { VoiceRoomChatMessage } from '../voiceChatTypes';

const room = { id: 'room-8d480fc5-aad9-48f5-a8a8-84e9bce6a2c2', name: 'Bon', description: 'Existing room' };
const actor = { id: 'author', username: 'author', displayName: 'Author', avatar: 'initials', isDemo: false } as const;
const message: VoiceRoomChatMessage = {
  id: '264c154a-65bc-4b06-a42a-10ac79c0432f', roomId: room.id, sequence: 7,
  senderId: actor.id, senderName: actor.displayName, body: 'Existing authored message',
  createdAt: '2026-11-28T20:37:30.571Z',
};
const collectionPath = `/api/voice/rooms/${room.id}/messages`;
const itemPath = `${collectionPath}/${message.id}`;
const proof = { csrfToken: 'A'.repeat(43), expiresAt: new Date(Date.now() + 600_000).toISOString() };
const hookOptions = { selectedRoomId: room.id, joinedRoomId: null, workspaceOpen: true, chatOpen: true };

function reply(status: number, body: unknown, html = false): Response {
  return {
    status,
    headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? (html ? 'text/html' : 'application/json') : null },
    json: async () => {
      if (html) throw new SyntaxError('Next.js HTML 404 is not JSON');
      return body;
    },
  } as Response;
}

function runtime(status = 404, code = 'NOT_FOUND', html = true) {
  const fetcher = jest.fn(async (input: RequestInfo | URL, options?: RequestInit): Promise<Response> => {
    const path = String(input);
    if (path === '/api/auth/me') return reply(200, { user: actor });
    if (path === '/api/auth/csrf') return reply(200, proof);
    if (path === `${collectionPath}?limit=50` && options?.method === 'GET') return reply(200, {
      roomId: room.id, items: [message], hasMoreOlder: false, hasMoreNewer: false,
      oldestCursor: '7', newestCursor: '7',
    });
    if (path === itemPath && ['PATCH', 'DELETE'].includes(options?.method ?? '')) return reply(status, { code, fields: [] }, html);
    throw new Error(`Unexpected fixture request: ${options?.method} ${path}`);
  });
  const api = new HttpAuthService({ fetch: fetcher }).createSessionApi(actor);
  return { api, fetcher };
}

const originalShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } });
});
afterAll(() => {
  for (const [key, descriptor] of [['showModal', originalShow], ['close', originalClose]] as const) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, key, descriptor);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
  }
});

test.each(['PATCH', 'DELETE'] as const)('v17 proxy HTML 404 on %s preserves the existing room, message and failed action state', async (method) => {
  const { api, fetcher } = runtime();
  function Chat() {
    const chat = useVoiceRoomChat({ api, ...hookOptions });
    return <VoiceRoomChatPanel
      room={room} currentUserId={actor.id} chatEnabled roomState={chat.byRoomId[room.id]}
      draft={chat.draftsByRoomId[room.id] ?? ''} onDraftChange={(draft) => chat.setDraft(room.id, draft)}
      onSend={(body) => chat.sendMessage(room.id, body)}
      onEditMessage={(id, body) => chat.editMessage(room.id, id, body)}
      onDeleteMessage={(id) => chat.deleteMessage(room.id, id)}
      onLoadOlder={() => chat.loadOlder(room.id)} onRetry={() => chat.loadInitial(room.id)} onClose={() => {}}
    />;
  }
  const { unmount } = render(<Chat />);
  try {
    await screen.findByText(message.body);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    if (method === 'PATCH') {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'Edit message' }), { target: { value: 'Pending edit' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save edit' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('This voice room no longer exists.');
      expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveValue('Pending edit');
      fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
    } else {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
      const dialog = screen.getByRole('dialog', { name: 'Delete message?' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('This voice room no longer exists.');
      expect(dialog).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Delete' })).toBeEnabled();
    }
    expect(screen.getByText(message.body)).toBeInTheDocument();
    expect(screen.queryByText('Message deleted.')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message Bon' })).toBeEnabled();
    const attempts = fetcher.mock.calls.filter(([path]) => path === itemPath);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]).toEqual([itemPath, expect.objectContaining({
      method, credentials: 'same-origin', redirect: 'error',
      headers: expect.objectContaining({ 'X-CSRF-Token': proof.csrfToken }),
      ...(method === 'PATCH' ? { body: JSON.stringify({ body: 'Pending edit' }) } : {}),
    })]);
    if (method === 'DELETE') expect(attempts[0]?.[1]?.body).toBeUndefined();
  } finally {
    unmount();
    api.dispose();
  }
});

test.each([
  [403, 'FORBIDDEN', 'You do not have access to this voice room chat.'],
  [404, 'NOT_FOUND', 'This voice room no longer exists.'],
  [500, 'INTERNAL_ERROR', 'The service is temporarily unavailable. Please try again.'],
] as const)('JSON API failure %s remains a failed mutation without discarding history or tombstoning a live message', async (status, code, error) => {
  const { api, fetcher } = runtime(status, code, false);
  const { result, unmount } = renderHook(() => useVoiceRoomChat({ api, ...hookOptions }));
  try {
    await waitFor(() => expect(result.current.byRoomId[room.id]?.loaded).toBe(true));
    let edited;
    let deleted;
    await act(async () => {
      edited = await result.current.editMessage(room.id, message.id, 'Rejected edit');
      deleted = await result.current.deleteMessage(room.id, message.id);
    });
    expect(edited).toEqual({ ok: false, error });
    expect(deleted).toEqual({ ok: false, error });
    expect(result.current.byRoomId[room.id]?.items).toEqual([message]);
    expect(result.current.byRoomId[room.id]?.deleted).toBe(false);
    const attempts = fetcher.mock.calls.filter(([path]) => path === itemPath);
    expect(attempts.map(([, options]) => options?.method)).toEqual(['PATCH', 'DELETE']);
  } finally {
    unmount();
    api.dispose();
  }
});
