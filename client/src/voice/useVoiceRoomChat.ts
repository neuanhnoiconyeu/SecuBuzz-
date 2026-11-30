import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, safeApiMessage, type SessionApi } from '@/api/sessionApi';
import type { MessageAttachment } from '@/messaging/messageModel';
import { readAttachmentBytes } from '@/messaging/attachmentFiles';
import { getAttachmentRule, sanitizeAttachmentName } from '../../../shared/attachmentPolicy';
import { matchesAttachmentSignature } from '../../../shared/attachmentSignatures';
import {
  createUuid,
  EMPTY_VOICE_CHAT_ROOM_STATE,
  mergeVoiceRoomChatMessages,
  parseVoiceRoomAttachment,
  parseVoiceRoomChatMessageResponse,
  parseVoiceRoomChatMutationResponse,
  parseVoiceRoomChatPage,
  parseVoiceRoomChatSendResponse,
  VOICE_CHAT_MAX_BODY_LENGTH,
  VOICE_CHAT_PAGE_LIMIT,
  type VoiceRealtimeBus,
  type VoiceRoomChatMessage,
  type VoiceRoomChatRoomState,
  type VoiceRoomChatSendOptions,
} from './voiceChatTypes';

function chatFailure(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code === 'not_found') return 'This voice room no longer exists.';
    if (error.code === 'forbidden') return 'You do not have access to this voice room chat.';
    if (error.code === 'unauthorized') return 'Your session expired. Sign in again.';
    return error.message;
  }
  return safeApiMessage(error, fallback);
}

interface PendingRequest {
  normalizedBody: string;
  requestId: string;
}

export function useVoiceRoomChat({
  api,
  selectedRoomId,
  joinedRoomId,
  workspaceOpen,
  chatOpen,
  realtimeBus,
}: {
  api: SessionApi | null;
  selectedRoomId: string;
  joinedRoomId: string | null;
  workspaceOpen: boolean;
  chatOpen: boolean;
  realtimeBus?: VoiceRealtimeBus | undefined;
}) {
  const [byRoomId, setByRoomId] = useState<Record<string, VoiceRoomChatRoomState>>({});
  const [draftsByRoomId, setDraftsByRoomId] = useState<Record<string, string>>({});
  const byRoomRef = useRef(byRoomId);
  byRoomRef.current = byRoomId;

  const staleRoomsRef = useRef(new Set<string>());
  const pendingSendIdRef = useRef<Record<string, PendingRequest>>({});
  const inFlightLoadRef = useRef(new Map<string, Promise<void>>());
  const inFlightOlderRef = useRef(new Set<string>());
  const mountedRef = useRef(true);

  const selectedRef = useRef(selectedRoomId);
  selectedRef.current = selectedRoomId;
  const joinedRef = useRef(joinedRoomId);
  joinedRef.current = joinedRoomId;
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const workspaceOpenRef = useRef(workspaceOpen);
  workspaceOpenRef.current = workspaceOpen;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    // Reset stale in-memory chat cache whenever the authenticated SessionApi changes or disposes.
    staleRoomsRef.current.clear();
    pendingSendIdRef.current = {};
    inFlightLoadRef.current.clear();
    inFlightOlderRef.current.clear();
    setByRoomId({});
    setDraftsByRoomId({});
  }, [api]);

  const updateRoom = useCallback((roomId: string, updater: (prev: VoiceRoomChatRoomState) => VoiceRoomChatRoomState) => {
    if (!mountedRef.current) return;
    setByRoomId((previous) => {
      const current = previous[roomId] ?? EMPTY_VOICE_CHAT_ROOM_STATE;
      return { ...previous, [roomId]: updater(current) };
    });
  }, []);

  const loadInitial = useCallback(async (roomId: string) => {
    if (!api) return;
    const existing = inFlightLoadRef.current.get(roomId);
    if (existing) return existing;

    const task = (async () => {
      updateRoom(roomId, (prev) => ({ ...prev, loading: true, error: null }));
      try {
        const raw = await api.request(`/api/voice/rooms/${roomId}/messages?limit=${VOICE_CHAT_PAGE_LIMIT}`);
        const page = parseVoiceRoomChatPage(raw, roomId);
        staleRoomsRef.current.delete(roomId);
        updateRoom(roomId, (prev) => {
          const merged = mergeVoiceRoomChatMessages(prev.items, page.items, roomId);
          return {
            ...prev,
            items: merged,
            loaded: true,
            loading: false,
            hasMoreOlder: page.hasMoreOlder,
            oldestCursor: merged.length ? String(merged[0]!.sequence) : null,
            newestCursor: merged.length ? String(merged[merged.length - 1]!.sequence) : null,
            error: null,
            deleted: false,
            ...(workspaceOpenRef.current && chatOpenRef.current && selectedRef.current === roomId ? { unreadCount: 0 } : {}),
          };
        });
      } catch (error) {
        const deleted = error instanceof ApiError && error.code === 'not_found';
        updateRoom(roomId, (prev) => ({
          ...prev,
          loading: false,
          error: chatFailure(error, 'Could not load room chat.'),
          deleted: prev.deleted || deleted,
        }));
      } finally {
        inFlightLoadRef.current.delete(roomId);
      }
    })();

    inFlightLoadRef.current.set(roomId, task);
    return task;
  }, [api, updateRoom]);

  const reconcileNew = useCallback(async (roomId: string) => {
    if (!api) return;
    const current = byRoomRef.current[roomId];
    if (!current?.loaded) {
      return loadInitial(roomId);
    }
    if (current.deleted) return;
    const existing = inFlightLoadRef.current.get(roomId);
    if (existing) return existing;

    const task = (async () => {
      try {
        let cursor = byRoomRef.current[roomId]?.newestCursor;
        if (!cursor) {
          inFlightLoadRef.current.delete(roomId);
          return loadInitial(roomId);
        }
        const collected: VoiceRoomChatMessage[] = [];
        for (let pageIndex = 0; pageIndex < 10; pageIndex += 1) {
          const raw = await api.request(`/api/voice/rooms/${roomId}/messages?limit=100&after=${cursor}`);
          const page = parseVoiceRoomChatPage(raw, roomId);
          collected.push(...page.items);
          if (!page.hasMoreNewer || !page.newestCursor || page.newestCursor === cursor) break;
          cursor = page.newestCursor;
        }
        staleRoomsRef.current.delete(roomId);
        if (collected.length > 0) {
          updateRoom(roomId, (prev) => {
            const previousIds = new Set(prev.items.map((item) => item.id));
            const addedCount = collected.filter((item) => !previousIds.has(item.id)).length;
            const merged = mergeVoiceRoomChatMessages(prev.items, collected, roomId);
            const activelyReading = workspaceOpenRef.current && chatOpenRef.current && selectedRef.current === roomId;
            return {
              ...prev,
              items: merged,
              oldestCursor: merged.length ? String(merged[0]!.sequence) : prev.oldestCursor,
              newestCursor: merged.length ? String(merged[merged.length - 1]!.sequence) : prev.newestCursor,
              unreadCount: activelyReading ? 0 : prev.unreadCount + addedCount,
              error: null,
            };
          });
        }
      } catch (error) {
        const deleted = error instanceof ApiError && error.code === 'not_found';
        updateRoom(roomId, (prev) => ({
          ...prev,
          error: chatFailure(error, 'Could not refresh room chat.'),
          deleted: prev.deleted || deleted,
        }));
      } finally {
        inFlightLoadRef.current.delete(roomId);
      }
    })();

    inFlightLoadRef.current.set(roomId, task);
    return task;
  }, [api, loadInitial, updateRoom]);

  const refreshMessage = useCallback(async (roomId: string, messageId: string) => {
    if (!api) return;
    try {
      const raw = await api.request(`/api/voice/rooms/${roomId}/messages/${messageId}`);
      const res = parseVoiceRoomChatMessageResponse(raw, roomId);
      updateRoom(roomId, (prev) => {
        if (!prev.loaded) return prev;
        const merged = mergeVoiceRoomChatMessages(prev.items, [res.message], roomId);
        return {
          ...prev,
          items: merged,
          oldestCursor: merged.length ? String(merged[0]!.sequence) : prev.oldestCursor,
          newestCursor: merged.length ? String(merged[merged.length - 1]!.sequence) : prev.newestCursor,
          error: null,
        };
      });
    } catch {
      /* Stale room state reconciles when reopened or refreshed. */
    }
  }, [api, updateRoom]);

  const reconcileLatestWindow = useCallback(async (roomId: string) => {
    if (!api) return;
    try {
      const raw = await api.request(`/api/voice/rooms/${roomId}/messages?limit=${VOICE_CHAT_PAGE_LIMIT}`);
      const page = parseVoiceRoomChatPage(raw, roomId);
      updateRoom(roomId, (prev) => {
        const merged = mergeVoiceRoomChatMessages(prev.items, page.items, roomId);
        return {
          ...prev,
          items: merged,
          loaded: true,
          oldestCursor: merged.length ? String(merged[0]!.sequence) : prev.oldestCursor,
          newestCursor: merged.length ? String(merged[merged.length - 1]!.sequence) : prev.newestCursor,
          error: null,
        };
      });
    } catch {
      /* Preserve loaded state if refresh fails transiently. */
    }
  }, [api, updateRoom]);

  const loadOlder = useCallback(async (roomId: string) => {
    if (!api || inFlightOlderRef.current.has(roomId)) return;
    const current = byRoomRef.current[roomId];
    if (!current || !current.hasMoreOlder || !current.oldestCursor || current.deleted) return;

    inFlightOlderRef.current.add(roomId);
    updateRoom(roomId, (prev) => ({ ...prev, loadingOlder: true, error: null }));
    try {
      const raw = await api.request(`/api/voice/rooms/${roomId}/messages?limit=${VOICE_CHAT_PAGE_LIMIT}&before=${current.oldestCursor}`);
      const page = parseVoiceRoomChatPage(raw, roomId);
      updateRoom(roomId, (prev) => {
        const merged = mergeVoiceRoomChatMessages(prev.items, page.items, roomId);
        return {
          ...prev,
          items: merged,
          loadingOlder: false,
          hasMoreOlder: page.hasMoreOlder,
          oldestCursor: merged.length ? String(merged[0]!.sequence) : prev.oldestCursor,
          newestCursor: merged.length ? String(merged[merged.length - 1]!.sequence) : prev.newestCursor,
          error: null,
        };
      });
    } catch (error) {
      const deleted = error instanceof ApiError && error.code === 'not_found';
      updateRoom(roomId, (prev) => ({
        ...prev,
        loadingOlder: false,
        error: chatFailure(error, 'Could not load older messages.'),
        deleted: prev.deleted || deleted,
      }));
    } finally {
      inFlightOlderRef.current.delete(roomId);
    }
  }, [api, updateRoom]);

  const uploadAttachment = useCallback(async (
    roomId: string,
    file: File,
    signal: AbortSignal,
    voiceDurationSeconds?: number,
  ): Promise<MessageAttachment> => {
    if (!api) throw new ApiError('unauthorized');
    const cleanName = sanitizeAttachmentName(file.name);
    const rule = getAttachmentRule(cleanName);
    const uploadMime = file.type && (rule?.mimeTypes.includes(file.type.split(';')[0]!.trim().toLowerCase()) || file.type.startsWith('audio/webm'))
      ? file.type.split(';')[0]!.trim().toLowerCase()
      : (rule?.mimeTypes[0] ?? 'application/octet-stream');
    const headers: Record<string, string> = {
      'Content-Type': uploadMime,
      'X-File-Name': encodeURIComponent(cleanName),
      'X-File-Name-Encoding': 'percent-utf8',
    };
    if (voiceDurationSeconds !== undefined) {
      headers['X-Attachment-Kind'] = 'voice';
      headers['X-Voice-Duration'] = String(voiceDurationSeconds);
    }
    const path = `/api/voice/rooms/${roomId}/attachments`;
    let payload: unknown;
    if (api.binary) {
      payload = await api.binary(path, { method: 'POST', body: file, headers, signal });
    } else {
      const csrfToken = document.querySelector<HTMLMetaElement>('meta[name="secubuzz-csrf-token"]')?.content
        ?? (await api.realtimeAuth?.())?.csrfToken
        ?? '';
      const response = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        mode: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal,
        headers: {
          Accept: 'application/json',
          ...headers,
          ...(csrfToken ? { 'X-CSRF-Token': csrfToken } : {}),
        },
        body: file,
      });
      if (!response.ok) throw new ApiError(response.status === 404 ? 'not_found' : response.status === 413 ? 'resource_limit' : 'validation');
      payload = await response.json();
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new ApiError('invalid_response');
    }
    return parseVoiceRoomAttachment((payload as Record<string, unknown>).attachment, roomId);
  }, [api]);

  const downloadAttachmentBlob = useCallback(async (
    roomId: string,
    attachment: MessageAttachment,
    signal: AbortSignal,
  ): Promise<Blob> => {
    const valid = parseVoiceRoomAttachment(attachment, roomId);
    let buffer: ArrayBuffer;
    if (api?.binary) {
      const raw = await api.binary(valid.url, { method: 'GET', signal });
      if (!(raw instanceof ArrayBuffer)) throw new ApiError('invalid_response');
      buffer = raw;
    } else {
      const response = await fetch(valid.url, {
        credentials: 'same-origin',
        mode: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal,
      });
      if (!response.ok) {
        throw new Error(response.status === 404 || response.status === 410
          ? 'This file has expired, was removed, or is no longer available to you.'
          : 'The file could not be downloaded. Check your session and try again.');
      }
      buffer = await response.arrayBuffer();
    }
    if (buffer.byteLength !== valid.sizeBytes) {
      throw new Error('The downloaded file does not match its attachment details.');
    }
    const blob = new Blob([buffer], { type: valid.mimeType ?? 'application/octet-stream' });
    const head = new Uint8Array(await readAttachmentBytes(blob.slice(0, 4096)));
    if (!matchesAttachmentSignature(valid.name, head)) {
      throw new Error('The downloaded file does not match its file signature.');
    }
    return blob;
  }, [api]);

  const sendMessage = useCallback(async (
    roomId: string,
    rawText: string,
    options?: VoiceRoomChatSendOptions,
  ): Promise<boolean> => {
    if (!api) return false;
    const attachmentIds = options?.attachmentIds ? [...options.attachmentIds] : [];
    const voiceAttachmentId = options?.voiceAttachmentId ?? null;
    const hasMedia = attachmentIds.length > 0 || voiceAttachmentId !== null;
    const normalized = rawText.replace(/\r\n?/gu, '\n').trim();
    if ((!hasMedia && !normalized) || [...normalized].length > VOICE_CHAT_MAX_BODY_LENGTH) return false;
    if (byRoomRef.current[roomId]?.sending || byRoomRef.current[roomId]?.deleted) return false;

    const signature = JSON.stringify([normalized, attachmentIds, voiceAttachmentId]);
    const existingPending = pendingSendIdRef.current[roomId];
    const requestId = existingPending && existingPending.normalizedBody === signature
      ? existingPending.requestId
      : createUuid();
    pendingSendIdRef.current[roomId] = { normalizedBody: signature, requestId };

    updateRoom(roomId, (prev) => ({ ...prev, sending: true, sendError: null }));
    try {
      const raw = await api.request(`/api/voice/rooms/${roomId}/messages`, {
        method: 'POST',
        body: {
          body: normalized,
          requestId,
          ...(attachmentIds.length ? { attachmentIds } : {}),
          ...(voiceAttachmentId ? { voiceAttachmentId } : {}),
        },
        status: [200, 201],
      });
      const result = parseVoiceRoomChatSendResponse(raw, roomId);
      if (pendingSendIdRef.current[roomId]?.requestId === requestId) {
        delete pendingSendIdRef.current[roomId];
      }
      updateRoom(roomId, (prev) => {
        const merged = mergeVoiceRoomChatMessages(prev.items, [result.message], roomId);
        return {
          ...prev,
          items: merged,
          loaded: true,
          sending: false,
          sendError: null,
          oldestCursor: merged.length ? String(merged[0]!.sequence) : prev.oldestCursor,
          newestCursor: merged.length ? String(merged[merged.length - 1]!.sequence) : prev.newestCursor,
        };
      });
      setDraftsByRoomId((prev) => ({ ...prev, [roomId]: '' }));
      return true;
    } catch (error) {
      const deleted = error instanceof ApiError && error.code === 'not_found';
      if (deleted && pendingSendIdRef.current[roomId]?.requestId === requestId) {
        delete pendingSendIdRef.current[roomId];
      }
      updateRoom(roomId, (prev) => ({
        ...prev,
        sending: false,
        sendError: chatFailure(error, 'Message could not be sent. Check your connection and retry.'),
        deleted: prev.deleted || deleted,
      }));
      return false;
    }
  }, [api, updateRoom]);

  const setDraft = useCallback((roomId: string, value: string) => {
    setDraftsByRoomId((prev) => ({ ...prev, [roomId]: value }));
    updateRoom(roomId, (prev) => (prev.sendError ? { ...prev, sendError: null } : prev));
  }, [updateRoom]);

  const editMessage = useCallback(async (
    roomId: string,
    messageId: string,
    rawText: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!api) return { ok: false, error: 'Room chat is unavailable.' };
    const normalized = rawText.replace(/\r\n?/gu, '\n').trim();
    if (!normalized || [...normalized].length > VOICE_CHAT_MAX_BODY_LENGTH) {
      return { ok: false, error: `Messages must be between 1 and ${VOICE_CHAT_MAX_BODY_LENGTH} characters.` };
    }
    try {
      const raw = await api.request(`/api/voice/rooms/${roomId}/messages/${messageId}`, {
        method: 'PATCH',
        body: { body: normalized },
      });
      const res = parseVoiceRoomChatMutationResponse(raw, roomId, ['updated', 'unchanged']);
      updateRoom(roomId, (prev) => ({
        ...prev,
        items: mergeVoiceRoomChatMessages(prev.items, [res.message], roomId),
        error: null,
      }));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: chatFailure(error, 'Could not save message edit.') };
    }
  }, [api, updateRoom]);

  const deleteMessage = useCallback(async (
    roomId: string,
    messageId: string,
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!api) return { ok: false, error: 'Room chat is unavailable.' };
    try {
      const raw = await api.request(`/api/voice/rooms/${roomId}/messages/${messageId}`, {
        method: 'DELETE',
      });
      const res = parseVoiceRoomChatMutationResponse(raw, roomId, ['deleted', 'duplicate']);
      updateRoom(roomId, (prev) => ({
        ...prev,
        items: mergeVoiceRoomChatMessages(prev.items, [res.message], roomId),
        error: null,
      }));
      return { ok: true };
    } catch (error) {
      return { ok: false, error: chatFailure(error, 'Could not delete message.') };
    }
  }, [api, updateRoom]);

  const markRoomDeleted = useCallback((roomId: string) => {
    staleRoomsRef.current.delete(roomId);
    delete pendingSendIdRef.current[roomId];
    updateRoom(roomId, (prev) => ({
      ...prev,
      deleted: true,
      sending: false,
      error: 'This voice room was deleted.',
    }));
  }, [updateRoom]);

  useEffect(() => {
    if (!api || !workspaceOpen || !chatOpen || !selectedRoomId) return;
    const current = byRoomRef.current[selectedRoomId];
    if (current?.unreadCount) {
      updateRoom(selectedRoomId, (prev) => ({ ...prev, unreadCount: 0 }));
    }
    if (!current?.loaded && !current?.loading && !current?.error) {
      void loadInitial(selectedRoomId);
    } else if (staleRoomsRef.current.has(selectedRoomId) && !current?.loading) {
      staleRoomsRef.current.delete(selectedRoomId);
      void reconcileNew(selectedRoomId);
      void reconcileLatestWindow(selectedRoomId);
    }
  }, [api, workspaceOpen, chatOpen, selectedRoomId, loadInitial, reconcileLatestWindow, reconcileNew, updateRoom]);

  useEffect(() => {
    if (!realtimeBus) return;
    return realtimeBus.subscribe((event) => {
      if (event.type === 'room-deleted') {
        markRoomDeleted(event.roomId);
        return;
      }
      if (event.type === 'profile-updated') {
        if (!mountedRef.current) return;
        setByRoomId((prev) => {
          let changed = false;
          const next: Record<string, VoiceRoomChatRoomState> = {};
          for (const [roomId, state] of Object.entries(prev)) {
            let roomChanged = false;
            const updatedItems = state.items.map((item) => {
              if (item.senderId !== event.userId) return item;
              const nextUrl = event.avatarUrl ?? undefined;
              if (item.senderName === event.displayName && item.senderAvatar === event.avatar && item.senderAvatarUrl === nextUrl) {
                return item;
              }
              roomChanged = true;
              const updated: VoiceRoomChatMessage = {
                ...item,
                senderName: event.displayName,
                senderAvatar: event.avatar,
              };
              if (nextUrl) {
                return { ...updated, senderAvatarUrl: nextUrl };
              }
              const { senderAvatarUrl: _removed, ...withoutUrl } = updated;
              return withoutUrl;
            });
            if (roomChanged) {
              changed = true;
              next[roomId] = { ...state, items: updatedItems };
            } else {
              next[roomId] = state;
            }
          }
          return changed ? next : prev;
        });
        return;
      }
      if (event.type === 'reconnected') {
        const targets = new Set<string>();
        if (workspaceOpenRef.current && chatOpenRef.current && selectedRef.current) targets.add(selectedRef.current);
        if (joinedRef.current && byRoomRef.current[joinedRef.current]?.loaded) targets.add(joinedRef.current);
        for (const [id, state] of Object.entries(byRoomRef.current)) {
          if (state.loaded && !targets.has(id)) staleRoomsRef.current.add(id);
        }
        for (const roomId of targets) {
          void reconcileNew(roomId);
          void reconcileLatestWindow(roomId);
        }
        return;
      }
      if (event.type === 'message-edited' || event.type === 'message-deleted') {
        const roomState = byRoomRef.current[event.roomId];
        const activelyOpen = workspaceOpenRef.current && chatOpenRef.current && selectedRef.current === event.roomId;
        if (activelyOpen || roomState?.loaded) {
          void refreshMessage(event.roomId, event.messageId);
        } else {
          staleRoomsRef.current.add(event.roomId);
        }
        return;
      }
      if (event.type === 'message-new') {
        const roomState = byRoomRef.current[event.roomId];
        const activelyOpen = workspaceOpenRef.current && chatOpenRef.current && selectedRef.current === event.roomId;
        if (activelyOpen) {
          void reconcileNew(event.roomId);
        } else if (roomState?.loaded) {
          void reconcileNew(event.roomId);
        } else {
          staleRoomsRef.current.add(event.roomId);
          if (selectedRef.current === event.roomId || joinedRef.current === event.roomId) {
            updateRoom(event.roomId, (prev) => ({ ...prev, unreadCount: prev.unreadCount + 1 }));
          }
        }
      }
    });
  }, [realtimeBus, markRoomDeleted, reconcileLatestWindow, reconcileNew, refreshMessage, updateRoom]);

  return {
    api,
    byRoomId,
    draftsByRoomId,
    loadInitial,
    loadOlder,
    reconcileNew,
    refreshMessage,
    uploadAttachment,
    downloadAttachmentBlob,
    sendMessage,
    editMessage,
    deleteMessage,
    setDraft,
    markRoomDeleted,
  };
}

export type VoiceRoomChatController = ReturnType<typeof useVoiceRoomChat>;

