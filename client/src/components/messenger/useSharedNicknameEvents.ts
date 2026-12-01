import { useEffect, useMemo, useState } from 'react';
import { ApiError, type SessionApi } from '@/api/sessionApi';
import type { ChatMessage } from '@/messaging/messageModel';
import { VIEWER_NICKNAMES_CHANGED } from '@/voice/viewerVoiceNames';

interface NicknameEvent {
  eventId: string;
  sequence: number;
  actorId: string;
  targetId: string;
  actorName: string;
  targetName: string;
  nickname: string | null;
  timestamp: string;
}
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));
const identifier = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,1023}$/.test(value);

function parseEvent(value: unknown, participants: ReadonlySet<string>): NicknameEvent {
  if (!record(value) || Object.keys(value).sort().join(',') !== 'actorId,actorName,eventId,nickname,sequence,targetId,targetName,timestamp' ||
    !identifier(value.eventId) || !identifier(value.actorId) || !identifier(value.targetId) ||
    !participants.has(value.actorId) || !participants.has(value.targetId) ||
    !Number.isSafeInteger(value.sequence) || (value.sequence as number) < 1 ||
    typeof value.actorName !== 'string' || value.actorName.length > 128 ||
    typeof value.targetName !== 'string' || value.targetName.length > 128 ||
    !(value.nickname === null || typeof value.nickname === 'string' && value.nickname.length > 0 && [...value.nickname].length <= 40) ||
    typeof value.timestamp !== 'string' || !Number.isFinite(Date.parse(value.timestamp))) throw new ApiError('invalid_response');
  return value as unknown as NicknameEvent;
}

async function load(api: SessionApi, conversationId: string, participants: ReadonlySet<string>, signal: AbortSignal): Promise<NicknameEvent[]> {
  const events: NicknameEvent[] = [], ids = new Set<string>(), cursors = new Set<string>();
  let cursor: string | null = null, last = Number.MAX_SAFE_INTEGER;
  for (let page = 0; page < 200; page += 1) {
    const suffix = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
    const raw = await api.request(`/api/conversations/${encodeURIComponent(conversationId)}/nickname-events?limit=50${suffix}`, { signal });
    if (signal.aborted || !record(raw) || Object.keys(raw).sort().join(',') !== 'items,nextCursor' || !Array.isArray(raw.items) || raw.items.length > 50 ||
      !(raw.nextCursor === null || typeof raw.nextCursor === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(raw.nextCursor))) throw new ApiError('invalid_response');
    for (const item of raw.items) {
      const event = parseEvent(item, participants);
      if (ids.has(event.eventId) || event.sequence >= last) throw new ApiError('invalid_response');
      ids.add(event.eventId);last = event.sequence;events.push(event);
    }
    cursor = raw.nextCursor;
    if (cursor === null) return events.reverse();
    if (cursors.has(cursor) || !raw.items.length) throw new ApiError('invalid_response');
    cursors.add(cursor);
  }
  throw new ApiError('resource_limit');
}

export function useSharedNicknameEvents(api: SessionApi, conversationId: string | null, participantIds: string): { messages: ChatMessage[]; error: boolean } {
  const [state, setState] = useState<{ key: string; events: NicknameEvent[]; error: boolean } | null>(null);
  const key = JSON.stringify([api.actor.id, conversationId, participantIds]);
  useEffect(() => {
    if (!conversationId) return;
    let active = true, controller: AbortController | null = null;
    const participants = new Set(participantIds.split('|'));
    const refresh = async () => {
      controller?.abort();const request = new AbortController();controller = request;
      try {
        const events = await load(api, conversationId, participants, request.signal);
        if (active && !request.signal.aborted) setState({ key, events, error: false });
      } catch {
        if (active && !request.signal.aborted) setState(previous => ({ key, events: previous?.key === key ? previous.events : [], error: true }));
      }
    };
    const changed = (event: Event) => {
      if ((event as CustomEvent<{ viewerId?: string }>).detail?.viewerId === api.actor.id) void refresh();
    };
    void refresh();window.addEventListener(VIEWER_NICKNAMES_CHANGED, changed);
    return () => {active = false;controller?.abort();window.removeEventListener(VIEWER_NICKNAMES_CHANGED, changed);};
  }, [api, conversationId, participantIds, key]);
  return useMemo(() => {
    if (!conversationId || state?.key !== key) return { messages: [], error: false };
    return { error: state.error, messages: state.events.map(event => ({
      id: `nickname:${String(event.sequence).padStart(20, '0')}:${event.eventId}`,conversationId,senderId:event.actorId,senderName:event.actorName,
      content: event.nickname === null ? `${event.actorName} removed ${event.targetName}'s nickname`
        : `${event.actorName} set ${event.targetName}'s nickname to ${event.nickname}`,
      timestamp:event.timestamp,type:'system' as const,deliveryStatus:'sent' as const,
    })) };
  }, [conversationId, key, state]);
}
