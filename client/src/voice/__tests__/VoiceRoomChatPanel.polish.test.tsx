import { useState, type ComponentProps } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { VoiceRoomChatPanel } from '@/components/voice/VoiceRoomChatPanel';
import { EMPTY_VOICE_CHAT_ROOM_STATE, type VoiceRoomChatMessage } from '../voiceChatTypes';

type Props = ComponentProps<typeof VoiceRoomChatPanel>;
const room = { id: 'lounge', name: 'Lounge', description: 'Shared room' };
const ownMessage: VoiceRoomChatMessage = {
  id: 'own-1', roomId: room.id, sequence: 1, senderId: 'self', senderName: 'Me',
  body: 'Editable note', createdAt: '2026-11-29T03:00:00.000Z',
};
const peerMessage = { ...ownMessage, id: 'peer-1', sequence: 2, senderId: 'peer', senderName: 'Peer', body: 'Hello' };

function props(overrides: Partial<Props> = {}): Props {
  return {
    room, currentUserId: 'self', chatEnabled: true, draft: '',
    roomState: { ...EMPTY_VOICE_CHAT_ROOM_STATE, loaded: true, items: [ownMessage, peerMessage] },
    onDraftChange: jest.fn(), onSend: jest.fn(async () => true),
    onEditMessage: jest.fn(async () => ({ ok: true })),
    onDeleteMessage: jest.fn(async () => ({ ok: true })),
    onLoadOlder: jest.fn(async () => {}), onRetry: jest.fn(async () => {}), onClose: jest.fn(),
    ...overrides,
  };
}

afterEach(() => jest.restoreAllMocks());

test('bounds the Voice Room Chat grid column to its container width', () => {
  const source = readFileSync(path.join(process.cwd(), 'src/styles/voice-rooms.css'), 'utf8');
  let gridColumns: string | undefined;
  postcss.parse(source).walkRules(rule => {
    if (rule.selector === '.voice-chat-sidebar') {
      rule.walkDecls('grid-template-columns', declaration => { gridColumns = declaration.value; });
    }
  });
  expect(gridColumns).toBe('minmax(0, 1fr)');
});

test('uses Messenger bare emoji presentation for both authors, including long sequences, flags and joined emoji', () => {
  const samples: Array<[string, boolean]> = [
    ['😀'.repeat(2), true], ['😀'.repeat(5), true], ['😀'.repeat(10), true],
    ['😀', true], ['❤️', true], ['👍🏽', true], ['👨‍👩‍👧‍👦', true], ['🇻🇳', true],
    ['1️⃣', true], ['😀'.repeat(18), true], ['😀 \n 👍🏽', true],
    ['Hello 😀', false], ['12345', false], ['#', false], ['❤\ufe0e', false],
  ];
  const items = samples.flatMap(([body], index) => [
    { ...ownMessage, id: `own-${index}`, sequence: index * 2 + 1, body },
    { ...peerMessage, id: `peer-${index}`, sequence: index * 2 + 2, body },
  ]);
  const { container } = render(<VoiceRoomChatPanel {...props({ roomState: { ...EMPTY_VOICE_CHAT_ROOM_STATE, items, loaded: true } })} />);
  samples.forEach(([, bare], index) => {
    for (const author of ['own', 'peer']) {
      const text = container.querySelector(`[data-message-id="${author}-${index}"] .voice-chat-text`);
      expect(text?.classList.contains('is-emoji-only')).toBe(bare);
    }
  });
});

test('keeps own and incoming sender names while aligning ownership by stable user ID', () => {
  const own = { ...ownMessage, senderId: 'viewer-id', senderName: 'Stored viewer name' };
  const peer = { ...peerMessage, senderName: 'Stored peer name' };
  const { container } = render(<VoiceRoomChatPanel {...props({
    currentUserId: 'viewer-id',
    profileDirectory: {
      'viewer-id': { displayName: 'Viewer nickname' },
      peer: { displayName: 'hihia' },
    },
    roomState: { ...EMPTY_VOICE_CHAT_ROOM_STATE, loaded: true, items: [own, peer] },
  })} />);
  const ownItem = container.querySelector('[data-message-id="own-1"]')!;
  const peerItem = container.querySelector('[data-message-id="peer-1"]')!;

  expect(ownItem).toHaveAttribute('data-own', 'true');
  expect(ownItem).toHaveClass('is-own');
  expect(ownItem.querySelector('.voice-chat-author')).toHaveTextContent('Viewer nickname');
  expect(ownItem.querySelector('.voice-chat-author')).not.toHaveTextContent('(You)');
  expect(peerItem).toHaveAttribute('data-own', 'false');
  expect(peerItem).toHaveClass('is-incoming');
  expect(peerItem.querySelector('.voice-chat-author')).toHaveTextContent('hihia');
});

test('places own actions before and outside content, with no actions on peer messages or tombstones', () => {
  const deleted = { ...ownMessage, id: 'deleted', sequence: 3, body: '', deleted: true };
  const { container } = render(<VoiceRoomChatPanel {...props({
    roomState: { ...EMPTY_VOICE_CHAT_ROOM_STATE, loaded: true, items: [ownMessage, peerMessage, deleted] },
  })} />);
  const trigger = screen.getByRole('button', { name: 'More actions' });
  const content = screen.getByText(ownMessage.body).closest('.voice-chat-content-wrap')!;
  expect(trigger.closest('.voice-chat-message-row')).toBe(content.parentElement);
  expect(content).not.toContainElement(trigger);
  expect(trigger.compareDocumentPosition(content) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(container.querySelector('.voice-chat-item-meta .voice-chat-actions')).toBeNull();
  expect(screen.getAllByRole('button', { name: 'More actions' })).toHaveLength(1);
});

test('renders the action menu outside the scroller, navigates by keyboard and restores focus on Escape and edit cancellation', async () => {
  render(<VoiceRoomChatPanel {...props()} />);
  const trigger = screen.getByRole('button', { name: 'More actions' });
  fireEvent.click(trigger);
  const menu = screen.getByRole('menu', { name: 'Message actions' });
  expect(menu.closest('.voice-chat-messages')).toBeNull();
  expect(menu.parentElement).toBe(screen.getByRole('complementary', { name: 'Lounge chat' }));
  expect(menu).not.toHaveClass('rx-popover');
  expect(trigger).toHaveAttribute('aria-controls', menu.id);
  const edit = within(menu).getByRole('menuitem', { name: 'Edit' });
  const remove = within(menu).getByRole('menuitem', { name: 'Delete' });
  expect(edit).toHaveFocus();
  fireEvent.keyDown(edit, { key: 'ArrowDown' });
  expect(remove).toHaveFocus();
  fireEvent.keyDown(remove, { key: 'ArrowDown' });
  expect(edit).toHaveFocus();
  fireEvent.keyDown(edit, { key: 'End' });
  expect(remove).toHaveFocus();
  fireEvent.keyDown(remove, { key: 'Home' });
  expect(edit).toHaveFocus();
  fireEvent.keyDown(edit, { key: 'Escape' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();

  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
  expect(screen.getByRole('textbox', { name: 'Edit message' })).toHaveFocus();
  fireEvent.keyDown(screen.getByRole('textbox', { name: 'Edit message' }), { key: 'Escape' });
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel edit' }));
  expect(trigger).toHaveFocus();

  fireEvent.click(trigger);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Edit message' }), { target: { value: 'Updated' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save edit' }));
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Edit message' })).not.toBeInTheDocument());
  expect(trigger).toHaveFocus();
});

test('dismisses menus on outside pointer/focus, Tab, room changes and message deletion', () => {
  const initial = props();
  const { rerender } = render(<VoiceRoomChatPanel {...initial} />);
  const trigger = screen.getByRole('button', { name: 'More actions' });
  const composer = screen.getByRole('textbox', { name: 'Message Lounge' });
  fireEvent.click(trigger);
  fireEvent.pointerDown(composer);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  fireEvent.click(trigger);
  fireEvent.focusIn(composer);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  fireEvent.click(trigger);
  fireEvent.keyDown(screen.getByRole('menuitem', { name: 'Edit' }), { key: 'Tab' });
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);
  rerender(<VoiceRoomChatPanel {...initial} room={{ ...room, id: 'study', name: 'Study' }} />);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
  rerender(<VoiceRoomChatPanel {...initial} room={{ ...room, id: 'study', name: 'Study' }} roomState={{
    ...EMPTY_VOICE_CHAT_ROOM_STATE, loaded: true, items: [{ ...ownMessage, deleted: true, body: '' }],
  }} />);
  expect(screen.queryByRole('menu')).not.toBeInTheDocument();
});

test.each([false, true])('anchors the menu beside its trigger, clamps bounds and follows scrolling (native popover: %s)', (native) => {
  const showDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
  const hideDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidePopover');
  const show = jest.fn();
  const hide = jest.fn();
  Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: native ? show : undefined });
  Object.defineProperty(HTMLElement.prototype, 'hidePopover', { configurable: true, value: hide });
  const rect = (left: number, top: number, width: number, height: number) => ({ left, top, right: left + width, bottom: top + height, width, height }) as DOMRect;
  let anchorTop = 500;
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.classList.contains('voice-chat-sidebar')) return rect(100, 40, 304, 500);
    if (this.classList.contains('voice-chat-action-btn')) return rect(390, anchorTop, 28, 28);
    if (this.classList.contains('voice-chat-menu')) return rect(0, 0, 152, 84);
    return rect(0, 0, 0, 0);
  });
  jest.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockImplementation(function (this: HTMLElement) {
    return this.closest('.voice-chat-sidebar');
  });
  try {
    const { unmount } = render(<VoiceRoomChatPanel {...props()} />);
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const menu = screen.getByRole('menu');
    expect(menu).toHaveStyle(native ? { position: 'fixed', left: '390px', top: '408px' } : { left: '144px', top: '368px', maxWidth: '288px' });
    anchorTop = 280;
    fireEvent.scroll(screen.getByRole('log'));
    expect(menu).toHaveStyle({ top: native ? '188px' : '148px' });
    unmount();
    expect(show).toHaveBeenCalledTimes(native ? 1 : 0);
    expect(hide).toHaveBeenCalledTimes(native ? 1 : 0);
  } finally {
    for (const [key, descriptor] of [['showPopover', showDescriptor], ['hidePopover', hideDescriptor]] as const) {
      if (descriptor) Object.defineProperty(HTMLElement.prototype, key, descriptor);
      else Reflect.deleteProperty(HTMLElement.prototype, key);
    }
  }
});

test('keeps emoji media captions in bubbles, preserves attachments/playback, and only offers Delete', () => {
  const attachment = { id: 'file', name: 'notes.txt', type: 'file' as const, mimeType: 'text/plain', sizeBytes: 5, url: 'blob:notes' };
  const items = [
    { ...ownMessage, body: '😀', attachments: [attachment] },
    { ...ownMessage, id: 'voice', sequence: 2, body: '👍🏽', voice: { audioUrl: 'blob:voice', durationSeconds: 3 } },
  ];
  render(<VoiceRoomChatPanel {...props({ roomState: { ...EMPTY_VOICE_CHAT_ROOM_STATE, items, loaded: true } })} />);
  expect(screen.getByText('😀')).not.toHaveClass('is-emoji-only');
  expect(screen.getByText('👍🏽')).not.toHaveClass('is-emoji-only');
  expect(screen.getByText('notes.txt')).toBeInTheDocument();
  expect(screen.getByLabelText('Voice message from Me')).toBeInTheDocument();
  for (const trigger of screen.getAllByRole('button', { name: 'More actions' })) {
    fireEvent.click(trigger);
    expect(screen.queryByRole('menuitem', { name: 'Edit' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
  }
});

test('keeps composer order, multiline drafts, caret insertion and repeated emoji picks across close/reopen/send cycles', async () => {
  const onSend = jest.fn<ReturnType<Props['onSend']>, Parameters<Props['onSend']>>(async () => true);
  function Composer() {
    const [draft, setDraft] = useState('first\nlast');
    return <VoiceRoomChatPanel {...props({ draft, onDraftChange: setDraft, onSend: async (body, options) => {
      const ok = await onSend(body, options);
      if (ok) setDraft('');
      return ok;
    } })} />;
  }
  render(<Composer />);
  const input = screen.getByRole('textbox', { name: 'Message Lounge' }) as HTMLTextAreaElement;
  const attach = screen.getByRole('button', { name: 'Attach files' });
  const mic = screen.getByRole('button', { name: 'Record voice message' });
  const emoji = screen.getByRole('button', { name: 'Choose emoji' });
  const send = screen.getByRole('button', { name: 'Send message' });
  const order = [attach, mic, emoji, input, send];
  order.slice(0, -1).forEach((control, index) => {
    expect(control.compareDocumentPosition(order[index + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
  expect(send).toHaveTextContent('');
  expect(send).toHaveClass('composer-send', 'ui-button--ghost');
  expect(input).toHaveValue('first\nlast');
  input.focus();
  input.setSelectionRange(0, 5);
  fireEvent.select(input);
  fireEvent.click(emoji);
  const picker = screen.getByRole('dialog', { name: 'Emoji picker' });
  fireEvent.click(within(picker).getByRole('tab', { name: 'Smileys' }));
  const choices = Array.from(picker.querySelectorAll<HTMLButtonElement>('[data-emoji]')).slice(0, 5);
  let expected = '';
  for (const choice of choices) {
    act(() => choice.focus());
    fireEvent.click(choice);
    expected += choice.dataset.emoji;
    expect(input).toHaveValue(`${expected}\nlast`);
    expect(picker).toBeInTheDocument();
    expect(choice).toHaveFocus();
  }
  fireEvent.click(within(picker).getByRole('button', { name: 'Close emoji picker' }));
  expect(emoji).toHaveFocus();
  fireEvent.click(emoji);
  fireEvent.keyDown(screen.getByRole('dialog', { name: 'Emoji picker' }), { key: 'Escape' });
  expect(emoji).toHaveFocus();
  fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
  expect(onSend).not.toHaveBeenCalled();
  fireEvent.click(send);
  await waitFor(() => expect(input).toHaveValue(''));
  expect(onSend).toHaveBeenCalledWith(`${expected}\nlast`, undefined);
  expect(send).toBeDisabled();
  fireEvent.click(emoji);
  const reopened = screen.getByRole('dialog', { name: 'Emoji picker' });
  const next = reopened.querySelector<HTMLButtonElement>('[data-emoji]')!;
  act(() => next.focus());
  fireEvent.click(next);
  expect(input).toHaveValue(next.dataset.emoji);
  expect(reopened).toBeInTheDocument();
});
