import { fireEvent, render, screen } from '@testing-library/react';
import { VoiceRoomChatPanel } from '@/components/voice/VoiceRoomChatPanel';
import { EMPTY_VOICE_CHAT_ROOM_STATE } from '../voiceChatTypes';

test('a title information button replaces the full disclosure row and reveals an accurate keyboard-accessible explanation', () => {
  const { container } = render(<VoiceRoomChatPanel room={{id:'lounge',name:'Lounge',description:''}} currentUserId="self" chatEnabled draft="hello"
    roomState={{...EMPTY_VOICE_CHAT_ROOM_STATE,loaded:true,items:[{id:'message',roomId:'lounge',sequence:1,senderId:'peer',senderName:'Peer',body:'hello',createdAt:'2024-11-29T12:00:00Z'}]}}
    onDraftChange={() => {}} onSend={async () => true} onLoadOlder={async () => {}} onRetry={async () => {}} onClose={() => {}} />);
  expect(container.querySelector('.voice-chat-security-bar')).toBeNull();
  expect(screen.queryByText('Not end-to-end encrypted')).not.toBeInTheDocument();
  const button = screen.getByRole('button', { name: 'Room chat security information' });
  expect(button.parentElement).toContainElement(screen.getByRole('heading', { name: 'Lounge' }));
  expect(button).toHaveAttribute('aria-expanded', 'false');
  const composer = screen.getByRole('textbox', { name: 'Message Lounge' });
  button.focus();
  fireEvent.click(button, { detail: 0 }); // Native Enter/Space activation dispatches click too.
  const note = screen.getByRole('note');
  expect(note).toHaveTextContent('Voice Room Chat messages are not end-to-end encrypted. Messages and supported media are stored on the server.');
  expect(button).toHaveAttribute('aria-expanded', 'true');
  expect(button).toHaveAttribute('aria-controls', note.id);
  expect(note.closest('header')).toContainElement(button);
  expect(screen.getByRole('log')).not.toContainElement(note);
  fireEvent.keyDown(button, { key: 'Escape' });
  expect(screen.queryByRole('note')).not.toBeInTheDocument();
  expect(button).toHaveFocus();
  expect(composer).toHaveValue('hello');
  expect(container.querySelector('.lucide-lock, .lucide-lock-open')).toBeNull();
  expect(screen.getByRole('button', { name: 'Close room chat' })).toBeInTheDocument();
});
