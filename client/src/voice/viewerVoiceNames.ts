import { ApiError, type SessionApi } from '@/api/sessionApi';
import type { VoiceRoomUserVisualProfile } from '@/components/voice/VoiceRoomChatPanel';

export type ViewerVoiceNames = Readonly<Record<string, string>>;
export const EMPTY_VIEWER_VOICE_NAMES: ViewerVoiceNames = Object.freeze({});
export const VIEWER_NICKNAMES_CHANGED = 'secubuzz:viewer-nicknames-changed';
const userIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/;
const conversationIdPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,1023}$/;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value && typeof value === 'object' && !Array.isArray(value));

function nickname(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || [...trimmed].length > 40 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)) return null;
  // Reject unpaired surrogates without depending on String.isWellFormed browser support.
  for (const point of trimmed) if (point.length === 1 && /[\ud800-\udfff]/u.test(point)) return null;
  return trimmed;
}

/** Entries come from the authenticated viewer's shared conversation projections. */
export function resolveViewerVoiceNames(viewerId: string, entries: readonly unknown[]): ViewerVoiceNames {
  if (!userIdPattern.test(viewerId)) return EMPTY_VIEWER_VOICE_NAMES;
  const names = new Map<string, string | null>();
  const ambiguous = new Set<string>();
  for (const entry of entries) {
    if (!record(entry) || typeof entry.userId !== 'string' || !userIdPattern.test(entry.userId)) continue;
    const name = entry.nickname === null ? null : nickname(entry.nickname);
    if ((entry.nickname !== null && !name) || typeof entry.conversationId !== 'string' || !conversationIdPattern.test(entry.conversationId) ||
        Object.keys(entry).sort().join(',') !== 'conversationId,nickname,userId') {
      ambiguous.add(entry.userId);
      continue;
    }
    const previous = names.get(entry.userId);
    if (names.has(entry.userId) && previous !== name) ambiguous.add(entry.userId);
    else names.set(entry.userId, name);
  }
  for (const id of ambiguous) names.delete(id);
  return Object.fromEntries([...names].filter((entry): entry is [string, string] => entry[1] !== null));
}

/** Complete pagination is required before applying aliases, so unseen conflicts cannot select a winner. */
export async function loadViewerVoiceNames(api: SessionApi, signal: AbortSignal): Promise<ViewerVoiceNames> {
  const entries: unknown[] = [];
  const seen = new Set<string>();
  let cursor: string | null = null;
  for (let page = 0; page < 20; page += 1) {
    const suffix = cursor ? `&cursor=${encodeURIComponent(cursor)}` : '';
    const raw = await api.request(`/api/conversations?contractVersion=2&voiceLabels=1&limit=50${suffix}`, { signal });
    if (signal.aborted) throw new ApiError('cancelled');
    // DATA projects two participant labels for each of up to 50 conversations.
    if (!record(raw) || raw.viewerId !== api.actor.id || Object.keys(raw).sort().join(',') !== 'items,nextCursor,viewerId' ||
        !Array.isArray(raw.items) || raw.items.length > 100 ||
        (raw.nextCursor !== null && (typeof raw.nextCursor !== 'string' || !/^[A-Za-z0-9_-]{1,2048}$/.test(raw.nextCursor)))) {
      throw new ApiError('invalid_response');
    }
    entries.push(...raw.items);
    cursor = raw.nextCursor as string | null;
    if (cursor === null) return resolveViewerVoiceNames(api.actor.id, entries);
    if (seen.has(cursor)) throw new ApiError('invalid_response');
    seen.add(cursor);
  }
  throw new ApiError('resource_limit');
}

/** Copy only the UI directory; canonical messages, presence and media metadata retain account names. */
export function applyViewerVoiceNames(
  directory: Readonly<Record<string, VoiceRoomUserVisualProfile>>,
  viewerId: string,
  names: ViewerVoiceNames,
): Record<string, VoiceRoomUserVisualProfile> {
  const local = { ...directory };
  if (!userIdPattern.test(viewerId)) return local;
  for (const [id, name] of Object.entries(names)) {
    local[id] = { ...directory[id], displayName: name };
  }
  return local;
}

/** Same-document invalidation carries no nickname payload; Socket.IO supplies the remote hint. */
export function notifyViewerNicknamesChanged(viewerId: string): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(VIEWER_NICKNAMES_CHANGED, { detail: { viewerId } }));
}
