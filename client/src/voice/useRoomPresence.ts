import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react';
import type { SessionApi } from '@/api/sessionApi';
import type { VoiceRoom } from './voiceRooms';
import {
  EMPTY_VOICE_PRESENCE_SNAPSHOT,
  parseVoiceRoomPresenceSnapshot,
  type VoiceRealtimeBus,
  type VoiceRoomPresenceSnapshot,
} from './voiceChatTypes';
import { LIVEKIT_PRESENCE_PATH, type VoiceRoomPresenceVersion } from '../../../shared/livekit';

export interface UseRoomPresenceOptions {
  readonly api: SessionApi | null;
  readonly rooms: readonly VoiceRoom[];
  readonly joinedRoomId: string | null;
  readonly voiceStatus: string;
  readonly realtimeBus?: VoiceRealtimeBus | undefined;
  readonly active?: boolean;
}

const REFRESH_AFTER_MS = 15_000;
const STALE_AFTER_MS = 30_000;

export function useRoomPresence({
  api, rooms, joinedRoomId, voiceStatus, realtimeBus, active = true,
}: UseRoomPresenceOptions) {
  const [state, setState] = useState({ api, snapshot: EMPTY_VOICE_PRESENCE_SNAPSHOT });
  const [loading, setLoading] = useState(false);
  const mountedRef = useRef(true);
  const currentApi = useRef(api);
  currentApi.current = api;
  const sequenceRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const inFlight = useRef<{ api: SessionApi; promise: Promise<void> } | null>(null);
  const versionRef = useRef<VoiceRoomPresenceVersion | null>(null);
  const retiredEpochs = useRef(new Set<string>());
  const removedRooms = useRef(new Set<string>());
  const receivedAt = useRef(0);
  const roomIds = rooms.map(room => room.id).sort().join('|');

  const setSnapshot = useCallback((value: SetStateAction<VoiceRoomPresenceSnapshot>) => {
    setState(previous => {
      const before = previous.api === api ? previous.snapshot : EMPTY_VOICE_PRESENCE_SNAPSHOT;
      const snapshot = typeof value === 'function' ? value(before) : value;
      return previous.api === api && before === snapshot ? previous : { api, snapshot };
    });
  }, [api]);

  const acceptSnapshot = useCallback((snapshot: VoiceRoomPresenceSnapshot): boolean => {
    if (currentApi.current !== api) return false;
    const version = snapshot.version, previous = versionRef.current;
    if (version) {
      if (retiredEpochs.current.has(version.epoch) ||
          (previous?.epoch === version.epoch && version.sequence <= previous.sequence)) return false;
      if (previous && previous.epoch !== version.epoch) retiredEpochs.current.add(previous.epoch);
      versionRef.current = version;
    } else if (previous) {
      // An unversioned old packet cannot overwrite an ordered snapshot.
      return false;
    }
    receivedAt.current = Date.now();
    if (removedRooms.current.size) {
      const nextRooms = { ...snapshot.rooms };
      for (const id of removedRooms.current) delete nextRooms[id];
      setSnapshot({ ...snapshot, rooms: nextRooms });
    } else setSnapshot(snapshot);
    return true;
  }, [api, setSnapshot]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; abortRef.current?.abort(); };
  }, []);

  useEffect(() => {
    sequenceRef.current += 1;
    abortRef.current?.abort();
    inFlight.current = null;
    versionRef.current = null;
    retiredEpochs.current.clear();
    removedRooms.current.clear();
    receivedAt.current = 0;
    setSnapshot(EMPTY_VOICE_PRESENCE_SNAPSHOT);
    setLoading(false);
  }, [api, setSnapshot]);

  const refresh = useCallback((): Promise<void> => {
    if (!api) return Promise.resolve();
    if (inFlight.current?.api === api) return inFlight.current.promise;
    const seq = ++sequenceRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (mountedRef.current) setLoading(true);
    const work = async () => {
      try {
        const raw = await api.request(LIVEKIT_PRESENCE_PATH, { signal: controller.signal });
        if (!mountedRef.current || controller.signal.aborted || seq !== sequenceRef.current || currentApi.current !== api) return;
        const parsed = parseVoiceRoomPresenceSnapshot(raw);
        if (parsed === EMPTY_VOICE_PRESENCE_SNAPSHOT) {
          receivedAt.current = 0;
          setSnapshot(parsed);
        } else acceptSnapshot(parsed);
      } catch {
        if (mountedRef.current && !controller.signal.aborted && seq === sequenceRef.current && currentApi.current === api) {
          receivedAt.current = 0;
          setSnapshot(EMPTY_VOICE_PRESENCE_SNAPSHOT);
        }
      } finally {
        if (mountedRef.current && seq === sequenceRef.current && currentApi.current === api) {
          setLoading(false);
          inFlight.current = null;
        }
      }
    };
    const job = { api, promise: Promise.resolve() };
    inFlight.current = job;
    job.promise = work();
    return job.promise;
  }, [api, acceptSnapshot, setSnapshot]);

  useEffect(() => {
    if (!api || !active) return;
    void refresh();
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    const timer = setInterval(() => {
      const age = receivedAt.current ? Date.now() - receivedAt.current : Infinity;
      if (age >= STALE_AFTER_MS) setSnapshot(EMPTY_VOICE_PRESENCE_SNAPSHOT);
      if (age >= REFRESH_AFTER_MS && document.visibilityState === 'visible') void refresh();
    }, 5_000);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
      sequenceRef.current += 1;
      abortRef.current?.abort();
      inFlight.current = null;
    };
  }, [api, active, refresh, roomIds, setSnapshot]);

  useEffect(() => {
    if (api && active && ['connected', 'disconnected', 'reconnecting', 'error'].includes(voiceStatus)) void refresh();
  }, [api, active, joinedRoomId, voiceStatus, refresh]);

  useEffect(() => {
    if (!api || !realtimeBus) return;
    const cancelPending = () => {
      sequenceRef.current += 1;
      abortRef.current?.abort();
      inFlight.current = null;
      setLoading(false);
    };
    return realtimeBus.subscribe((event) => {
      if (event.type === 'presence-updated') {
        const snapshot = parseVoiceRoomPresenceSnapshot({ status: event.status, rooms: event.rooms, ...(event.version ? { version: event.version } : {}) });
        if (snapshot === EMPTY_VOICE_PRESENCE_SNAPSHOT) return;
        if (acceptSnapshot(snapshot)) cancelPending();
        return;
      }
      if (event.type === 'room-deleted') {
        removedRooms.current.add(event.roomId);
        cancelPending();
        setSnapshot((prev) => {
          if (prev.status !== 'available' || !(event.roomId in prev.rooms)) return prev;
          const nextRooms = { ...prev.rooms };
          delete nextRooms[event.roomId];
          return { ...prev, rooms: nextRooms };
        });
        return;
      }
      if (event.type === 'profile-updated') {
        cancelPending();
        setSnapshot((prev) => {
          if (prev.status !== 'available') return prev;
          let changed = false;
          const nextRooms: VoiceRoomPresenceSnapshot['rooms'] = {};
          for (const [roomId, entry] of Object.entries(prev.rooms)) {
            const participants = entry.participants.map((person) => {
              if (person.userId !== event.userId) return person;
              changed = true;
              return { ...person, displayName: event.displayName, avatar: event.avatar, avatarUrl: event.avatarUrl };
            });
            nextRooms[roomId] = { count: participants.length, participants };
          }
          return changed ? { ...prev, rooms: nextRooms } : prev;
        });
        return;
      }
      if (event.type === 'reconnected' && active) void refresh();
    });
  }, [api, realtimeBus, active, acceptSnapshot, refresh, setSnapshot]);

  return {
    snapshot: state.api === api ? state.snapshot : EMPTY_VOICE_PRESENCE_SNAPSHOT,
    loading,
    refresh,
  };
}
