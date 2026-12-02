import { useCallback, useState } from 'react';
import type { ChatMessage } from '@/messaging/messageModel';

/** In-memory presentation for text in flight. The transport owns the encrypted pending record. */
export function useOptimisticText() {
  const [entries, setEntries] = useState<ChatMessage[]>([]);
  const begin = useCallback((conversationId: string, senderId: string, senderName: string, content: string) => {
    const id = crypto.randomUUID();
    const row: ChatMessage = { id, conversationId, senderId, senderName, content, type: 'text',
      timestamp: new Date().toISOString(), deliveryStatus: 'sending' };
    setEntries(existing => [...existing.filter(entry => entry.conversationId !== conversationId), row]);
    return id;
  }, []);
  const settle = useCallback((id: string, deliveryStatus: 'sent' | 'failed') => {
    setEntries(existing => existing.map(entry => entry.id === id ? { ...entry, deliveryStatus } : entry));
  }, []);
  const discard = useCallback((conversationId: string) => {
    setEntries(existing => existing.some(entry => entry.conversationId === conversationId)
      ? existing.filter(entry => entry.conversationId !== conversationId) : existing);
  }, []);
  const merge = (messages: ChatMessage[], conversationId: string) => {
    const persisted = new Set(messages.map(message => message.id));
    const additions = entries.filter(entry => entry.conversationId === conversationId && !persisted.has(entry.id));
    return additions.length ? [...messages, ...additions] : messages;
  };
  return { begin, settle, discard, merge };
}
