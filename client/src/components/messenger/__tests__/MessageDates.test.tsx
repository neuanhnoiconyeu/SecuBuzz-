import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { MessageList } from '../MessageList';
import { VoiceRoomChatPanel } from '@/components/voice/VoiceRoomChatPanel';
import { EMPTY_VOICE_CHAT_ROOM_STATE } from '@/voice/voiceChatTypes';
import type { ChatMessage } from '@/messaging/messageModel';

type HistoryMessage = { id: string; at: string; body?: string; editedAt?: string; deleted?: boolean };
type Chat = 'Messenger' | 'Voice Room';
const room = { id: 'lounge', name: 'Lounge', description: '' };
const noAction = () => {};
const loadOlder = jest.fn(async () => {});
const NativeDateTimeFormat = Intl.DateTimeFormat;

function view(chat: Chat, messages: HistoryMessage[]) {
  if (chat === 'Messenger') return <MessageList currentUserId="self" onRetryMessage={noAction} messages={messages.map((m): ChatMessage => ({
    id: m.id, conversationId: 'dm', senderId: 'peer', senderName: 'Peer', content: m.body ?? m.id,
    timestamp: m.at, type: 'text', deliveryStatus: 'delivered', isEdited: Boolean(m.editedAt), editedAt: m.editedAt, isDeleted: Boolean(m.deleted),
  }))} />;
  return <VoiceRoomChatPanel room={room} currentUserId="self" chatEnabled draft="" onDraftChange={noAction}
    onSend={async () => true} onLoadOlder={loadOlder} onRetry={loadOlder} onClose={noAction}
    roomState={{ ...EMPTY_VOICE_CHAT_ROOM_STATE, loaded: true, hasMoreOlder: true, items: messages.map(m => ({
      id: m.id, roomId: room.id, sequence: Date.parse(m.at), senderId: 'peer', senderName: 'Peer', body: m.body ?? m.id,
      createdAt: m.at, ...(m.editedAt ? { editedAt: m.editedAt } : {}), ...(m.deleted ? { deleted: true } : {}),
    })) }} />;
}

beforeEach(() => {
  jest.spyOn(Intl, 'DateTimeFormat').mockImplementation((locales, options) => new NativeDateTimeFormat(locales, { timeZone: 'UTC', ...options }));
});
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

describe.each<Chat>(['Messenger', 'Voice Room'])('%s calendar date separators', chat => {
  test('same-day history has one full historical date; month and year boundaries use creation time', () => {
    const messages = [
      { id: 'a', at: '2024-11-29T10:00:00Z' }, { id: 'b', at: '2024-11-29T18:00:00Z' },
      { id: 'c', at: '2024-12-01T08:00:00Z', editedAt: '2026-11-29T10:00:00Z' },
      { id: 'd', at: '2025-01-01T08:00:00Z', deleted: true },
    ];
    const { container, rerender } = render(view(chat, messages));
    expect(screen.getAllByRole('separator').map(el => el.textContent)).toEqual(['29 November 2024', '1 December 2024', '1 January 2025']);
    expect(screen.getByRole('separator', { name: '29 November 2024' }).querySelector('time')).toHaveAttribute('dateTime', '2024-11-29');
    expect(container.querySelector('[data-message-id="a"] time')).toHaveAttribute('dateTime', messages[0]!.at);
    rerender(view(chat, [...messages]));
    expect(screen.getAllByRole('separator')).toHaveLength(3);
    expect(container.querySelectorAll('[data-message-id]')).toHaveLength(4);
  });

  test('local dates near midnight follow the viewer timezone rather than the timestamp UTC date', () => {
    jest.mocked(Intl.DateTimeFormat).mockImplementation((locales, options) => new NativeDateTimeFormat(locales, { ...options, timeZone: 'Asia/Ho_Chi_Minh' }));
    render(view(chat, [{ id: 'a', at: '2024-11-29T16:59:00Z' }, { id: 'b', at: '2024-11-29T17:01:00Z' }]));
    expect(screen.getAllByRole('separator').map(el => el.textContent)).toEqual(['29 November 2024', '30 November 2024']);
  });

  test('prepending an older page coalesces its final date with the loaded page and preserves scroll', () => {
    let height = 500;
    jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height);
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const current = [{ id: 'c', at: '2024-11-30T12:00:00Z' }];
    const { container, rerender } = render(view(chat, current));
    const log = screen.getByRole('log');
    log.scrollTop = 80;
    fireEvent.scroll(log);
    if (chat === 'Voice Room') {
      fireEvent.click(screen.getByRole('button', { name: 'Load older messages' }));
      expect(loadOlder).toHaveBeenCalledTimes(1);
    }
    height = 900;
    const older = [{ id: 'a', at: '2024-11-29T10:00:00Z' }, { id: 'b', at: '2024-11-30T11:00:00Z' }, ...current];
    rerender(view(chat, older));
    expect(screen.getAllByRole('separator').map(el => el.textContent)).toEqual(['29 November 2024', '30 November 2024']);
    expect(log.scrollTop).toBe(480);
    expect([...container.querySelectorAll('[data-message-id]')].map(el => el.getAttribute('data-message-id'))).toEqual(['a', 'b', 'c']);
    rerender(view(chat, [...older]));
    expect(screen.getAllByRole('separator')).toHaveLength(2);
  });

  test('realtime insertion across midnight starts a date block without replacing per-message times', () => {
    const before = { id: 'before', at: '2024-11-29T23:59:00Z' };
    const after = { id: 'after', at: '2024-11-30T00:01:00Z' };
    const { container, rerender } = render(view(chat, [before]));
    const originalTime = container.querySelector('[data-message-id="before"] time')?.textContent;
    rerender(view(chat, [before, after]));
    expect(screen.getAllByRole('separator').map(el => el.textContent)).toEqual(['29 November 2024', '30 November 2024']);
    expect(container.querySelector('[data-message-id="before"] time')).toHaveTextContent(originalTime!);
    expect(container.querySelector('[data-message-id="after"] time')).toHaveAttribute('dateTime', after.at);
    if (chat === 'Messenger') expect(container.querySelector('[data-message-id="after"]')).not.toHaveClass('message-row-grouped');
  });

  test('a realtime date boundary preserves a viewer reading older messages and counts only the new message', () => {
    let height = 500;
    jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(() => height);
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(200);
    const before = { id: 'before', at: '2024-11-29T23:59:00Z' };
    const { rerender } = render(view(chat, [before]));
    const log = screen.getByRole('log');
    log.scrollTop = 60;
    fireEvent.scroll(log);
    height = 800;
    rerender(view(chat, [before, { id: 'after', at: '2024-11-30T00:01:00Z' }]));
    expect(log.scrollTop).toBe(60);
    expect(screen.getByRole('button', { name: chat === 'Messenger' ? /1 new message.*latest/ : 'New messages' })).toBeInTheDocument();
    expect(screen.getAllByRole('separator')).toHaveLength(2);
  });
});

test('interleaved call observations do not duplicate a Messenger message date', () => {
  const messages: ChatMessage[] = ['2024-11-29T12:00:00Z', '2024-11-29T12:02:00Z'].map((timestamp, i) => ({
    id: `m-${i}`, conversationId: 'dm', senderId: 'peer', senderName: 'Peer', content: 'hello', timestamp, type: 'text', deliveryStatus: 'delivered',
  }));
  const { container } = render(<MessageList messages={messages} currentUserId="self" onRetryMessage={noAction} callEvents={[
    { id: 'call', conversationId: 'dm', kind: 'voice', endedAt: Date.parse('2024-11-29T12:01:00Z'), durationMs: 1000, outcome: 'completed', confirmed: true },
  ]} />);
  expect(screen.getAllByRole('separator')).toHaveLength(1);
  expect([...container.querySelectorAll('[data-message-id], [data-call-id]')].map(el => el.getAttribute('data-message-id') ?? el.getAttribute('data-call-id'))).toEqual(['m-0', 'call', 'm-1']);
});

test('restores only normal Voice Room text to its accepted size and retains wrapping and standalone emoji size', () => {
  const css = postcss.parse(readFileSync(path.join(process.cwd(), 'src/styles/voice-rooms.css'), 'utf8'));
  const normal: Record<string, string> = {}, emoji: Record<string, string> = {}, scope: Record<string, string> = {};
  css.walkRules(rule => {
    const target = rule.selector === '.voice-chat-text' ? normal : rule.selector.includes('.voice-chat-text.is-emoji-only') ? emoji : rule.selector === '.voice-chat-sidebar' ? scope : null;
    if (target) rule.walkDecls(decl => { target[decl.prop] = decl.value; });
  });
  expect(normal['font-size']).toBe('.8rem');
  expect(normal['white-space']).toBe('pre-wrap');
  expect(normal['overflow-wrap']).toBe('anywhere');
  expect(emoji['font-size']).toBe('var(--voice-chat-emoji-size)');
  expect(scope['--voice-chat-emoji-size']).toBe('clamp(1.5rem, calc(1.35rem + .6vw), 1.75rem)');
  const bodies = ['hello', 'hello 😀', '😀😀😀', 'long text 😀 '.repeat(80)];
  const { container } = render(view('Voice Room', bodies.map((body, i) => ({ id: String(i), body, at: '2024-11-29T10:00:00Z' }))));
  expect([...container.querySelectorAll('.voice-chat-text')].map(el => el.classList.contains('is-emoji-only'))).toEqual([false, false, true, false]);
  const messenger = postcss.parse(readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8'));
  const body: Record<string, string> = {};
  messenger.walkRules(rule => { if (rule.selector === '.message-bubble' && rule.parent?.type === 'root') rule.walkDecls(decl => { body[decl.prop] = decl.value; }); });
  expect(body['font-size']).toBe('var(--type-body-size)');
  expect(body['line-height']).toBe('var(--type-body-line)');
});
