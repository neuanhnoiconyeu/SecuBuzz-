import type { ChatMessage } from '@/messaging/messageModel';
import type { GroupDecryptedRow } from './groupSession';
import { decodeAuthenticatedContent } from '@/messaging/authenticatedContent';
import { getAttachmentRule } from '../../../shared/attachmentPolicy';

/** Presentation only. These projections never create transport payloads or key material. */
export function presentGroupMessages(rows: readonly GroupDecryptedRow[],
  isHidden?: (conversationId: string, messageId: string) => boolean): {
  messages: ChatMessage[]; verifiedIds: ReadonlySet<string>;
} {
  const verifiedIds = new Set<string>();
  const visible = rows.filter(row => !isHidden?.(row.message.conversationId, row.message.id));
  const byId = new Map(visible.map(row => [row.message.id, row]));
  const decoded = new Map(visible.map(row => {
    const m = row.message;
    const content = row.text === null || row.error || m.state !== 'active' ? null : decodeAuthenticatedContent(row.text);
    const mismatchedAttachment = content?.attachments?.some(a =>
      a.conversationId !== m.conversationId || a.messageId !== m.id || a.senderId !== m.senderId);
    return [row, mismatchedAttachment ? null : content] as const;
  }));
  const messages = [...visible].sort((a, b) => a.message.sequence - b.message.sequence).map(row => {
    const content = decoded.get(row);
    const m = row.message, deleted = m.state === 'deleted';
    const unreadable = !deleted && (row.error !== null || row.text === null || !content);
    const verified = !deleted && !unreadable;
    if (verified) verifiedIds.add(m.id);
    const message: ChatMessage = { id: m.id, conversationId: m.conversationId, senderId: m.senderId,
      senderName: m.senderName, timestamp: m.timestamp, type: unreadable ? 'security_alert' : 'text',
      content: deleted ? 'Message deleted' : unreadable ? row.error ?? 'Message unavailable on this device.' : content?.text ?? '',
      deliveryStatus: 'sent', ...(deleted ? { isDeleted: true } : {}) };
    if (verified && content?.forwarded) message.isForwarded = true;
    if (verified && m.edit) { message.isEdited = true; message.editedAt = m.updatedAt; }
    if (verified && content?.attachments) message.attachments = content.attachments.map(a => ({ id: a.id, name: a.name, mimeType: a.mimeType, sizeBytes: a.size,
      type: getAttachmentRule(a.name)!.kind, url: '', encrypted: a }));
    if (verified && content?.voice) {
      const voice = content.voice, file = message.attachments!.find(candidate => candidate.id === voice.attachmentId)!;
      message.type = 'voice'; message.voice = { audioUrl: '', durationSeconds: voice.durationSeconds, attachment: file };
      message.attachments = message.attachments!.filter(candidate => candidate.id !== voice.attachmentId);
    }
    if (verified && content?.reply) {
      const { messageId, senderId } = content.reply;
      const original = byId.get(messageId);
      if (messageId !== m.id && (!original || (original.message.conversationId === m.conversationId && original.message.senderId === senderId))) {
        const available = original && decoded.get(original);
        message.replyTo = {
          messageId,
          senderName: available ? original.message.senderName : 'a message',
          contentSnippet: available ? available.text.slice(0, 60) || (available.voice ? 'Voice message' : 'Attachment') : 'Original message unavailable.',
        };
      }
    }
    return message;
  });
  return { messages, verifiedIds };
}
