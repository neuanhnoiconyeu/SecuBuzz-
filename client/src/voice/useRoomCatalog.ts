import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type SessionApi } from '@/api/sessionApi';
import { isScopedGroupVoiceRoomId, LIVEKIT_ROOM_ID } from '../../../shared/livekit';
import { DEFAULT_VOICE_ROOM_NAMES, VOICE_ROOMS, type VoiceRoom } from './voiceRooms';

export function parseRoomCatalog(value: unknown, groupId?: string): VoiceRoom[] {
  const items = (value as {items?:unknown})?.items;
  if (!Array.isArray(items) || items.length > 200) throw new ApiError('invalid_response');
  const ids = new Set<string>();
  return items.map((r: unknown) => {
    const room = r as VoiceRoom;
    if (!room || typeof room.id !== 'string' || !LIVEKIT_ROOM_ID.test(room.id) || ids.has(room.id) ||
      (groupId ? room.groupId !== groupId || !isScopedGroupVoiceRoomId(room.id) || typeof room.canManage !== 'boolean'
        : room.groupId !== undefined || isScopedGroupVoiceRoomId(room.id)) ||
      typeof room.name !== 'string' || !room.name.trim() || room.name.length > 64 ||
      typeof room.description !== 'string' || room.description.length > 500 ||
      !(room.ownerId === null || typeof room.ownerId === 'string') ||
      !(room.ownerName === null || typeof room.ownerName === 'string')) throw new ApiError('invalid_response');
    ids.add(room.id);
    // Migration 0014 rows with ownerId=null are SQL-immutable; project current default names by stable ID.
    const defaultName = room.ownerId === null ? DEFAULT_VOICE_ROOM_NAMES[room.id] : undefined;
    return defaultName && defaultName !== room.name ? { ...room, name: defaultName } : room;
  });
}
export function roomFailure(error: unknown): string {
  return error instanceof ApiError && error.code === 'conflict' ? 'That room name is already in use, or the request changed. Refresh and try again.'
    : error instanceof ApiError && error.code === 'forbidden' ? 'Only the room owner can change or delete this room.'
      : error instanceof ApiError ? error.message : 'Voice rooms could not be updated. Please try again.';
}

/** The DATA catalog is authoritative. Polling never invents occupancy or clears rooms on a failed read. */
export function useRoomCatalog(api: SessionApi | null, groupId?: string) {
  const path = groupId ? `/api/voice/rooms?groupId=${encodeURIComponent(groupId)}` : '/api/voice/rooms';
  const [snapshot, setSnapshot] = useState<{ api: SessionApi; path: string; rooms: readonly VoiceRoom[] } | null>(null);
  const [error, setError] = useState('');
  const alive = useRef(false), currentApi = useRef(api), currentPath = useRef(path);
  currentApi.current = api;
  currentPath.current = path;
  const inFlight = useRef<{api:SessionApi;path:string;dirty:boolean;promise:Promise<void>} | null>(null);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!api) return;
    if (inFlight.current?.api === api && inFlight.current.path === path) { inFlight.current.dirty = true; return inFlight.current.promise; }
    const job = {api,path,dirty:false,promise:Promise.resolve()};
    const current = () => alive.current && currentApi.current === api && currentPath.current === path && !signal?.aborted;
    const work = async () => {
      do {
        job.dirty = false;
        try {
          const items = parseRoomCatalog(await api.request(path, {signal}), groupId);
          if (current()) { setSnapshot({ api, path, rooms: items }); setError(''); }
        } catch (e) {
          if (current()) {
            if (groupId && e instanceof ApiError && ['not_found', 'forbidden', 'unauthorized'].includes(e.code)) setSnapshot(null);
            setError(roomFailure(e));
          }
        }
      } while (job.dirty && current());
    };
    job.promise = work().finally(() => { if (inFlight.current === job) inFlight.current = null; });
    inFlight.current = job; return job.promise;
  }, [api, groupId, path]);
  useEffect(() => {
    alive.current = true; const abort = new AbortController();
    setError(''); void refresh(abort.signal);
    const timer = setInterval(() => { void refresh(abort.signal); }, 3000);
    return () => { alive.current = false; abort.abort(); clearInterval(timer); };
  }, [refresh]);
  const loaded = snapshot?.path === path && snapshot.api === api;
  return {rooms: loaded ? snapshot.rooms : groupId ? [] : VOICE_ROOMS, loaded, error, refresh};
}
