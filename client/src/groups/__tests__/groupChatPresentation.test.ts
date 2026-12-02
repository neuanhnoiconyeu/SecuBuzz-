import { presentGroupMessages } from '../groupChatPresentation';
import type { GroupDecryptedRow } from '../groupSession';
import type { GroupStoredMessage } from '../groupApi';
import { AUTHENTICATED_CONTENT_PREFIX, encodeAuthenticatedContent } from '@/messaging/authenticatedContent';
import type { EncryptedAttachmentManifest } from '../../../../shared/encryptedAttachments';

const manifest = (overrides: Partial<EncryptedAttachmentManifest> = {}): EncryptedAttachmentManifest => ({
  v: 1 as const, id: crypto.randomUUID(), conversationId: 'group-1', messageId: crypto.randomUUID(), senderId: 'alice',
  name: 'notes.txt', mimeType: 'text/plain', size: 12, key: 'A'.repeat(43), iv: 'A'.repeat(16), sha256: 'a'.repeat(64),
  ...overrides,
});
const row = (sequence: number, overrides: Partial<GroupStoredMessage> = {}): GroupStoredMessage => ({
  storageId: `storage-${sequence}`, id: crypto.randomUUID(), conversationId: 'group-1', senderId: 'alice', senderName: 'Alice',
  timestamp: '2026-11-30T00:00:00.000Z', type: 'text', encryption: { keyId: 'key-1' } as GroupStoredMessage['encryption'],
  storedAt: '2026-11-30T00:00:01.000Z', updatedAt: '2026-11-30T00:00:01.000Z',
  sequence, revision: 0, state: 'active', deletedAt: null, ...overrides,
});

test('decrypted group text presents in sequence order without wire metadata', () => {
  const first = { message: row(1), text: 'First group message', error: null };
  const second = { message: row(2), text: 'Second group message', error: null };
  const result = presentGroupMessages([second, first]);
  expect(result.messages.map(m => m.content)).toEqual(['First group message', 'Second group message']);
  expect(result.messages[0]).toMatchObject({ id: first.message.id, conversationId: 'group-1', senderId: 'alice',
    senderName: 'Alice', timestamp: first.message.timestamp, type: 'text', deliveryStatus: 'sent' });
  expect(JSON.stringify(result.messages)).not.toContain('key-1');
  expect(result.messages.every(m => !m.demoOnly && !m.encryption)).toBe(true);
  expect([...result.verifiedIds]).toEqual([first.message.id, second.message.id]);
});

test('plain group text without the content prefix still presents as text', () => {
  const legacy = { message: row(1), text: 'Plain group text', error: null };
  expect(presentGroupMessages([legacy]).messages[0]).toMatchObject({ type: 'text', content: 'Plain group text' });
});

test('deleted tombstones and undecryptable rows never display ciphertext or claim verification', () => {
  const unreadable: GroupDecryptedRow = { message: row(1), text: null, error: 'Unable to decrypt this group message.' };
  const deleted: GroupDecryptedRow = { message: row(2, { state: 'deleted', encryption: null, revision: 1, deletedAt: '2026-11-30T00:00:02.000Z' }), text: null, error: null };
  const result = presentGroupMessages([unreadable, deleted]);
  expect(result.messages[0]).toMatchObject({ type: 'security_alert', content: 'Unable to decrypt this group message.' });
  expect(result.messages[1]).toMatchObject({ isDeleted: true, content: 'Message deleted' });
  expect(result.verifiedIds.size).toBe(0);
});

test('unsupported application content becomes an explicit unreadable state', () => {
  const invalid = { message: row(1), text: AUTHENTICATED_CONTENT_PREFIX + '{"v":999,"text":"Unsupported"}', error: null };
  const result = presentGroupMessages([invalid]);
  expect(result.messages[0]).toMatchObject({ type: 'security_alert', content: 'Message unavailable on this device.' });
  expect(result.verifiedIds.size).toBe(0);
});

test('attachment manifests must bind to this exact group message and sender', () => {
  const bound = manifest();
  const message = row(1, { id: bound.messageId });
  const ok = presentGroupMessages([{ message, text: encodeAuthenticatedContent({ text: 'Files', attachments: [bound] }), error: null }]);
  expect(ok.messages[0]?.attachments?.[0]).toMatchObject({ id: bound.id, name: 'notes.txt', sizeBytes: 12, type: 'file', encrypted: bound });
  expect(ok.verifiedIds.has(message.id)).toBe(true);
  const forged = manifest();
  const attack = presentGroupMessages([{ message: row(2), text: encodeAuthenticatedContent({ text: 'Files', attachments: [forged] }), error: null }]);
  expect(attack.messages[0]?.type).toBe('security_alert');
  expect(attack.messages[0]?.attachments).toBeUndefined();
  expect(attack.verifiedIds.size).toBe(0);
});

test('voice messages present with verified metadata and no duplicate file entry', () => {
  const voice = manifest({ name: 'voice.wav', mimeType: 'audio/wav', size: 32044 });
  const message = row(1, { id: voice.messageId });
  const text = encodeAuthenticatedContent({ text: '', attachments: [voice], voice: { v: 1, attachmentId: voice.id, durationSeconds: 2 } });
  const result = presentGroupMessages([{ message, text, error: null }]);
  expect(result.messages[0]?.type).toBe('voice');
  expect(result.messages[0]?.voice).toMatchObject({ audioUrl: '', durationSeconds: 2, attachment: { encrypted: voice } });
  expect(result.messages[0]?.attachments).toEqual([]);
  expect(result.verifiedIds.has(message.id)).toBe(true);
});

test('local hiding filters group rows without changing raw history', () => {
  const visible = { message: row(1), text: 'Visible', error: null };
  const hidden = { message: row(2), text: 'Hidden', error: null };
  const rows = [visible, hidden], original = JSON.stringify(rows);
  const isHidden = (conversationId: string, messageId: string) => conversationId === 'group-1' && messageId === hidden.message.id;
  expect(presentGroupMessages(rows, isHidden).messages.map(m => m.content)).toEqual(['Visible']);
  expect(presentGroupMessages(rows, isHidden).verifiedIds.has(hidden.message.id)).toBe(false);
  expect(presentGroupMessages(rows).messages).toHaveLength(2);
  expect(JSON.stringify(rows)).toBe(original);
});

test('group reply quotes require the verified original sender and respect local hiding', () => {
  const original = { message: row(1), text: 'Verified original', error: null };
  const reply = (senderId: string) => ({ message: row(2, { senderId: 'bob', senderName: 'Bob' }),
    text: encodeAuthenticatedContent({ text: 'Reply', reply: { messageId: original.message.id, senderId } }), error: null });
  expect(presentGroupMessages([original, reply('alice')]).messages[1]?.replyTo).toMatchObject({
    senderName: 'Alice', contentSnippet: 'Verified original',
  });
  expect(presentGroupMessages([original, reply('charlie')]).messages[1]?.replyTo).toBeUndefined();
  expect(presentGroupMessages([original, reply('alice')], (_group, id) => id === original.message.id).messages[0]?.replyTo)
    .toMatchObject({ contentSnippet: 'Original message unavailable.' });
});
