import { useEffect, useRef, useState } from 'react';
import type { SessionApi } from '@/api/sessionApi';
import { GroupRealtime } from './groupRealtime';
import { signGroupRealtimeProof } from './groupCrypto';
import type { GroupMessagingSession } from './groupSession';
import type { RemoteGroup } from './groupModel';

export type GroupActivity = { id: string; groupId: string; groupName: string; name: string; kind: 'message' | 'buzz' };

/** Retains only the short-lived typing and notification metadata for authorized group activity. */
export function useBackgroundGroupActivity(api: SessionApi, session: GroupMessagingSession, groups: readonly RemoteGroup[],
  visibleGroup: string | null, enabled: boolean, onActivity?: (event: GroupActivity) => void) {
  const [typing, setTyping] = useState<Record<string, Record<string, string>>>({});
  const live = useRef<GroupRealtime | null>(null);
  const current = useRef({ groups, visibleGroup, onActivity });
  current.current = { groups, visibleGroup, onActivity };
  const scopeKey = enabled ? groups.filter(group => !group.archived).map(group => group.id).sort().join('|') : '';

  useEffect(() => {
    if (!enabled || !api.realtimeAuth) return;
    let active = true;
    const seen = new Set<string>();
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const notify = (groupId: string, id: string, name: string, kind: GroupActivity['kind']) => {
      const { groups, visibleGroup, onActivity } = current.current;
      const group = groups.find(candidate => !candidate.archived && candidate.id === groupId);
      if (!active || !group || visibleGroup === groupId && !document.hidden) return;
      const key = JSON.stringify([groupId, id]);
      if (seen.has(key)) return;
      seen.add(key);
      if (seen.size > 500) seen.delete(seen.values().next().value!);
      onActivity?.({ id: key, groupId, groupName: group.name, name, kind });
    };
    const engine = new GroupRealtime(api, window.location.origin, {
      onMessage: async envelope => {
        if (!active || envelope.senderId === api.actor.id ||
            current.current.visibleGroup === envelope.conversationId && !document.hidden) return false;
        try {
          await session.decryptIncoming(envelope);
          notify(envelope.conversationId, envelope.id, envelope.senderName, 'message');
          return active;
        } catch { return false; }
      },
      onTyping: event => {
        const id = JSON.stringify([event.conversationId, event.userId]);
        const change = (name?: string) => setTyping(previous => {
          const users = { ...previous[event.conversationId] };
          if (name) users[event.userId] = name;
          else delete users[event.userId];
          return { ...previous, [event.conversationId]: users };
        });
        clearTimeout(timers.get(id));
        timers.delete(id);
        change(event.isTyping ? event.displayName : undefined);
        if (event.isTyping) timers.set(id, setTimeout(() => { timers.delete(id); change(); }, 5000));
      },
      onBuzz: event => notify(event.conversationId, event.id, event.displayName, 'buzz'),
      onKeysChanged() {}, onDeleted() {}, onUpdated() {}, onConnection() {},
    }, { groupDeviceProof: async csrf => signGroupRealtimeProof(await session.initialize(), csrf) });
    live.current = engine;
    return () => {
      active = false;
      for (const timer of timers.values()) clearTimeout(timer);
      live.current = null;
      engine.dispose();
    };
  }, [api, enabled, session]);

  useEffect(() => { live.current?.watchGroups(scopeKey ? scopeKey.split('|') : []); }, [api, enabled, scopeKey, session]);
  return typing;
}
