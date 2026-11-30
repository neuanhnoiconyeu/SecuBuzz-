import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SessionApi } from '@/api/sessionApi';
import type { AuthUser } from '@/auth/authModel';
import { useAuth } from '@/auth/AuthProvider';
import type { VoiceRoomUserVisualProfile } from '@/components/voice/VoiceRoomChatPanel';
import { useLiveKitConnection } from './useLiveKitConnection';
import { useLiveVoiceRoom } from './useLiveVoiceRoom';
import { useRoomCatalog } from './useRoomCatalog';
import { useRoomPresence } from './useRoomPresence';
import { useVoiceRoomChat } from './useVoiceRoomChat';
import { useViewerVoiceNames } from './useViewerVoiceNames';
import { applyViewerVoiceNames } from './viewerVoiceNames';
import type { VoiceRealtimeBus } from './voiceChatTypes';
import { VOICE_ROOMS } from './voiceRooms';

export interface PersistentVoiceSessionOptions {
  readonly workspaceOpen?: boolean;
  readonly realtimeBus?: VoiceRealtimeBus | undefined;
}

/**
 * Owns the active Voice Room API catalog, LiveKit connection, media tracks,
 * Screen Share subscription state, per-user Web Audio state, and persistent room chat above view switches.
 */
export function usePersistentVoiceSession(user: AuthUser, options: PersistentVoiceSessionOptions = {}) {
  const { workspaceOpen = true, realtimeBus } = options;
  const auth = useAuth();
  const createApi = auth.createSessionApi;
  const [api, setApi] = useState<SessionApi | null>(null);
  useEffect(() => {
    const next = createApi?.() ?? null;
    setApi(next);
    return () => next?.dispose();
  }, [createApi, auth.sessionVersion]);

  const catalog = useRoomCatalog(api);
  const { service } = useLiveKitConnection('voice-room', undefined, api ?? undefined);
  const voice = useLiveVoiceRoom(service, user, catalog.rooms);
  const presence = useRoomPresence({
    api,
    active: workspaceOpen,
    rooms: catalog.rooms,
    joinedRoomId: voice.joinedRoomId,
    voiceStatus: voice.status,
    realtimeBus,
  });
  const [selectedRoomId, setSelectedRoomId] = useState(VOICE_ROOMS[0]!.id);
  const [chatOpen, setChatOpen] = useState(false);
  const [deletedNotice, setDeletedNotice] = useState<string | null>(null);
  const [liveProfiles, setLiveProfiles] = useState<Record<string, VoiceRoomUserVisualProfile>>({});
  const chat = useVoiceRoomChat({
    api,
    selectedRoomId,
    joinedRoomId: voice.joinedRoomId,
    workspaceOpen,
    chatOpen,
    realtimeBus,
  });

  useEffect(() => {
    setLiveProfiles({});
  }, [api]);

  useEffect(() => {
    if (!realtimeBus) return;
    return realtimeBus.subscribe((event) => {
      if (event.type === 'reconnected') {
        // Fresh account snapshots recover avatar changes missed while the socket was offline.
        setLiveProfiles({});
        return;
      }
      if (event.type !== 'profile-updated') return;
      setLiveProfiles((prev) => ({
        ...prev,
        [event.userId]: {
          displayName: event.displayName,
          avatar: event.avatar,
          avatarUrl: event.avatarUrl,
        },
      }));
    });
  }, [realtimeBus]);

  const viewerNames = useViewerVoiceNames(api, workspaceOpen);
  const profileDirectory = useMemo<Record<string, VoiceRoomUserVisualProfile>>(() => {
    const map: Record<string, VoiceRoomUserVisualProfile> = {};
    const orderedMessages = Object.values(chat.byRoomId)
      .flatMap((state) => state.items)
      .sort((a, b) => Date.parse(a.editedAt ?? a.createdAt) - Date.parse(b.editedAt ?? b.createdAt));
    for (const msg of orderedMessages) {
      map[msg.senderId] = {
        displayName: msg.senderName,
        avatar: msg.senderAvatar,
        ...(msg.senderAvatarUrl !== undefined ? { avatarUrl: msg.senderAvatarUrl } : {}),
      };
    }
    if (presence.snapshot.status === 'available') {
      for (const entry of Object.values(presence.snapshot.rooms)) {
        for (const participant of entry.participants) {
          if (!participant.userId) continue;
          map[participant.userId] = {
            displayName: participant.displayName,
            avatar: participant.avatar,
            avatarUrl: participant.avatarUrl,
          };
        }
      }
    }
    for (const [userId, profile] of Object.entries(liveProfiles)) {
      map[userId] = profile;
    }
    map[user.id] = {
      displayName: user.displayName,
      avatar: user.avatar,
      avatarUrl: user.avatarUrl ?? null,
    };
    return applyViewerVoiceNames(map, user.id, viewerNames);
  }, [chat.byRoomId, presence.snapshot, liveProfiles, user.id, user.displayName, user.avatar, user.avatarUrl, viewerNames]);

  const { targetRoomId, leave } = voice;
  const { markRoomDeleted } = chat;
  useEffect(() => {
    if (!catalog.loaded) return;
    if (targetRoomId && !catalog.rooms.some((entry) => entry.id === targetRoomId)) {
      void leave();
      markRoomDeleted(targetRoomId);
      setDeletedNotice('The room was deleted. You have left voice.');
    }
    if (!catalog.rooms.some((entry) => entry.id === selectedRoomId)) {
      if (selectedRoomId.startsWith('room-')) {
        markRoomDeleted(selectedRoomId);
        setDeletedNotice('The room was deleted. You have left voice.');
      }
      setSelectedRoomId(catalog.rooms[0]?.id ?? VOICE_ROOMS[0]!.id);
    }
  }, [catalog.loaded, catalog.rooms, targetRoomId, leave, selectedRoomId, markRoomDeleted]);

  const clearDeletedNotice = useCallback(() => setDeletedNotice(null), []);
  const toggleChat = useCallback(() => setChatOpen((prev) => !prev), []);

  return {
    api,
    catalog,
    presence,
    voice,
    selectedRoomId,
    setSelectedRoomId,
    chatOpen,
    setChatOpen,
    toggleChat,
    chat,
    profileDirectory,
    deletedNotice,
    clearDeletedNotice,
  };
}

export type PersistentVoiceSession = ReturnType<typeof usePersistentVoiceSession>;
