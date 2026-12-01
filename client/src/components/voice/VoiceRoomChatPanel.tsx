import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  ArrowDown,
  Check,
  Edit2,
  Info,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Paperclip,
  Send,
  Smile,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { Button, Dialog } from '@/components/ui';
import { EmojiPicker } from '@/components/messenger/EmojiPicker';
import { MessageDateSeparator } from '@/components/messenger/MessageDateSeparator';
import { messageCalendarDate } from '@/messaging/messageCalendarDate';
import { isEmojiOnlyMessage } from '@/components/messenger/emojiData';
import { MessageAttachmentView } from '@/components/messenger/MessageAttachmentView';
import { VoiceMessageView } from '@/components/messenger/VoiceMessageView';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import type { ProfileAvatarId } from '@/profiles/profileModel';
import { useAnchoredMessagePopover } from '@/hooks/useAnchoredMessagePopover';
import { useAttachmentDrafts } from '@/hooks/useAttachmentDrafts';
import { useVoiceRecording } from '@/hooks/useVoiceRecording';
import { extractClipboardImages } from '@/messaging/clipboardImages';
import { inspectVoiceAudio } from '@/messaging/voiceAudio';
import type { MessageAttachment } from '@/messaging/messageModel';
import type { VoiceRoom } from '@/voice/voiceRooms';
import {
  EMPTY_VOICE_CHAT_ROOM_STATE,
  VOICE_CHAT_MAX_BODY_LENGTH,
  type VoiceRoomChatMessage,
  type VoiceRoomChatRoomState,
  type VoiceRoomChatSendOptions,
} from '@/voice/voiceChatTypes';
import { ATTACHMENT_ACCEPT, ATTACHMENT_HINT, formatAttachmentSize } from '../../../../shared/attachmentPolicy';
import { VOICE_LIMITS } from '../../../../shared/encryptedVoice';

export interface VoiceRoomUserVisualProfile {
  readonly displayName?: string | undefined;
  readonly avatar?: ProfileAvatarId | undefined;
  readonly avatarUrl?: string | null | undefined;
}

interface VoiceRoomChatPanelProps {
  room: VoiceRoom;
  currentUserId: string;
  chatEnabled: boolean;
  roomState?: VoiceRoomChatRoomState;
  draft: string;
  profileDirectory?: Readonly<Record<string, VoiceRoomUserVisualProfile>> | undefined;
  onDraftChange(value: string): void;
  onUploadAttachment?(file: File, signal: AbortSignal, voiceDurationSeconds?: number): Promise<MessageAttachment>;
  onFetchAttachment?(attachment: MessageAttachment, signal: AbortSignal): Promise<Blob>;
  onSend(body: string, options?: VoiceRoomChatSendOptions): Promise<boolean>;
  onEditMessage?(messageId: string, body: string): Promise<{ ok: boolean; error?: string }>;
  onDeleteMessage?(messageId: string): Promise<{ ok: boolean; error?: string }>;
  onLoadOlder(): Promise<void>;
  onRetry(): Promise<void>;
  onClose(): void;
}

const VOICE_EXTENSION_BY_MIME: Record<string, string> = {
  'audio/webm': 'weba',
  'audio/mp4': 'm4a',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
};

function formatMessageTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatFullTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString();
}

function formatClock(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function VoiceRoomChatPanel({
  room,
  currentUserId,
  chatEnabled,
  roomState = EMPTY_VOICE_CHAT_ROOM_STATE,
  draft,
  profileDirectory,
  onDraftChange,
  onUploadAttachment,
  onFetchAttachment,
  onSend,
  onEditMessage,
  onDeleteMessage,
  onLoadOlder,
  onRetry,
  onClose,
}: VoiceRoomChatPanelProps) {
  const asideRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const emojiTriggerRef = useRef<HTMLButtonElement>(null);
  const emojiPanelRef = useRef<HTMLDivElement>(null);
  const actionMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const actionMenuPanelRef = useRef<HTMLDivElement>(null);
  const pinnedToBottomRef = useRef(true);
  const prevRoomIdRef = useRef(room.id);
  const prevLastSeqRef = useRef<number | null>(null);
  const prevFirstSeqRef = useRef<number | null>(null);
  const preserveScrollRef = useRef<{ scrollHeight: number; scrollTop: number } | null>(null);
  const selectionRef = useRef<{ start: number; end: number }>({ start: draft.length, end: draft.length });
  const pendingCaretRef = useRef<number | null>(null);
  const dragDepthRef = useRef(0);
  const editLock = useRef(false);
  const deleteLock = useRef(false);
  const restoreEditFocusRef = useRef(false);

  const [hasUnseenBelow, setHasUnseenBelow] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);
  const securityTriggerRef = useRef<HTMLButtonElement>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [confirmDeleteMessage, setConfirmDeleteMessage] = useState<VoiceRoomChatMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [stagedAttachments, setStagedAttachments] = useState<readonly MessageAttachment[]>([]);
  const [stagedVoiceId, setStagedVoiceId] = useState<string | null>(null);

  const roomUpload = useCallback(
    (file: File, signal: AbortSignal) => {
      if (!onUploadAttachment) throw new Error('File upload is unavailable.');
      return onUploadAttachment(file, signal);
    },
    [onUploadAttachment],
  );

  const disabled = !chatEnabled || roomState.deleted;
  const attachments = useAttachmentDrafts({ disabled, uploadAttachment: roomUpload });
  const voice = useVoiceRecording(chatEnabled, roomState.deleted, { maxSeconds: VOICE_LIMITS.maxSeconds, maxBytes: VOICE_LIMITS.maxBytes });

  const closeEmoji = useCallback((restoreFocus?: boolean) => {
    setEmojiOpen(false);
    if (restoreFocus) emojiTriggerRef.current?.focus();
  }, []);

  const closeActionMenu = useCallback((restoreFocus?: boolean) => {
    setMenuOpenId(null);
    if (restoreFocus) actionMenuTriggerRef.current?.focus();
  }, []);

  const syncSelection = useCallback((el?: HTMLTextAreaElement | null) => {
    const target = el ?? textareaRef.current;
    if (!target) return;
    const len = target.value.length;
    const start = Math.max(0, Math.min(target.selectionStart ?? len, len));
    const end = Math.max(start, Math.min(target.selectionEnd ?? start, len));
    selectionRef.current = { start, end };
  }, []);

  useLayoutEffect(() => {
    const target = textareaRef.current;
    if (!target) return;
    target.style.height = 'auto';
    target.style.height = `${target.scrollHeight}px`;
    const caret = pendingCaretRef.current;
    if (caret === null) return;
    pendingCaretRef.current = null;
    const clamped = Math.max(0, Math.min(caret, target.value.length));
    selectionRef.current = { start: clamped, end: clamped };
    try {
      target.setSelectionRange?.(clamped, clamped);
    } catch {
      /* Ignore selection restoration errors when textarea is inactive. */
    }
  }, [draft, room.id]);

  useAnchoredMessagePopover(
    emojiPanelRef,
    emojiTriggerRef,
    emojiOpen ? 'room-chat-emoji' : null,
    closeEmoji,
    true,
  );

  useAnchoredMessagePopover(
    actionMenuPanelRef,
    actionMenuTriggerRef,
    menuOpenId,
    closeActionMenu,
    false,
    asideRef,
  );

  const items = roomState.items;
  const messageDates = useMemo(() => items.map(message => messageCalendarDate(message.createdAt)), [items]);
  const menuMessage = items.find((message) => message.id === menuOpenId && message.senderId === currentUserId && !message.deleted && !disabled);
  const menuHasMedia = Boolean(menuMessage?.attachments?.length || menuMessage?.voice);
  const canEditMenu = Boolean(menuMessage && onEditMessage && !menuHasMedia);
  const canDeleteMenu = Boolean(menuMessage && onDeleteMessage);

  useEffect(() => {
    if (menuOpenId && !canEditMenu && !canDeleteMenu) closeActionMenu(true);
  }, [menuOpenId, canEditMenu, canDeleteMenu, closeActionMenu]);

  useEffect(() => {
    if (menuOpenId) actionMenuPanelRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [menuOpenId]);

  useLayoutEffect(() => {
    if (!editingId && restoreEditFocusRef.current) {
      restoreEditFocusRef.current = false;
      actionMenuTriggerRef.current?.focus();
    }
  }, [editingId]);

  const finishEditing = () => {
    restoreEditFocusRef.current = true;
    setEditingId(null);
    setEditError(null);
  };

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const controls = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)'));
    const index = controls.indexOf(document.activeElement as HTMLButtonElement);
    let next: number | undefined;
    if (event.key === 'ArrowDown') next = (index + 1) % controls.length;
    if (event.key === 'ArrowUp') next = (index - 1 + controls.length) % controls.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = controls.length - 1;
    if (next !== undefined) {
      event.preventDefault();
      controls[next]?.focus();
    } else if (event.key === 'Tab') {
      closeActionMenu(true);
    }
  };

  const firstSeq = items[0]?.sequence ?? null;
  const lastSeq = items[items.length - 1]?.sequence ?? null;

  const { drafts: draftAttachments, clearAccepted, clearError: clearAttachmentError, remove: removeAttachmentDraft } = attachments;
  const { cancel: cancelVoiceRecording, clearDraft: clearVoiceDraft } = voice;

  useEffect(() => {
    if (prevRoomIdRef.current !== room.id) {
      prevRoomIdRef.current = room.id;
      pinnedToBottomRef.current = true;
      prevFirstSeqRef.current = null;
      prevLastSeqRef.current = null;
      preserveScrollRef.current = null;
      dragDepthRef.current = 0;
      setDragActive(false);
      setHasUnseenBelow(false);
      setEmojiOpen(false);
      selectionRef.current = { start: 0, end: 0 };
      pendingCaretRef.current = null;
      setMenuOpenId(null);
      setEditingId(null);
      setEditDraft('');
      setEditError(null);
      setConfirmDeleteMessage(null);
      setDeleteError(null);
      setSecurityOpen(false);
      setMediaError(null);
      setStagedAttachments([]);
      setStagedVoiceId(null);
      clearAccepted();
      clearAttachmentError();
      cancelVoiceRecording();
      clearVoiceDraft();
    }
  }, [room.id, clearAccepted, clearAttachmentError, cancelVoiceRecording, clearVoiceDraft]);

  useEffect(() => {
    if (!editingId) return;
    const current = items.find((item) => item.id === editingId);
    if (!current || current.deleted) {
      setEditingId(null);
      setEditError(null);
    }
  }, [items, editingId]);

  const submitEdit = async (messageId: string) => {
    if (editLock.current || !onEditMessage) return;
    const trimmed = editDraft.replace(/\r\n?/gu, '\n').trim();
    if (!trimmed) {
      setEditError('Message cannot be empty.');
      return;
    }
    if ([...trimmed].length > VOICE_CHAT_MAX_BODY_LENGTH) {
      setEditError(`Messages must be ${VOICE_CHAT_MAX_BODY_LENGTH} characters or fewer.`);
      return;
    }
    editLock.current = true;
    setSavingEdit(true);
    setEditError(null);
    try {
      const result = await onEditMessage(messageId, trimmed);
      if (result.ok) {
        finishEditing();
        setEditDraft('');
      } else {
        setEditError(result.error ?? 'Could not save message edit.');
      }
    } finally {
      editLock.current = false;
      setSavingEdit(false);
    }
  };

  const confirmDelete = async () => {
    if (deleteLock.current || !confirmDeleteMessage || !onDeleteMessage) return;
    deleteLock.current = true;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await onDeleteMessage(confirmDeleteMessage.id);
      if (result.ok) {
        if (editingId === confirmDeleteMessage.id) {
          setEditingId(null);
          setEditError(null);
        }
        setConfirmDeleteMessage(null);
      } else {
        setDeleteError(result.error ?? 'Could not delete message.');
      }
    } finally {
      deleteLock.current = false;
      setDeleting(false);
    }
  };

  useLayoutEffect(() => {
    const el = listRef.current;
    if (!el) return;

    if (preserveScrollRef.current && firstSeq !== prevFirstSeqRef.current) {
      const delta = el.scrollHeight - preserveScrollRef.current.scrollHeight;
      el.scrollTop = preserveScrollRef.current.scrollTop + Math.max(0, delta);
      preserveScrollRef.current = null;
      prevFirstSeqRef.current = firstSeq;
      prevLastSeqRef.current = lastSeq;
      return;
    }

    const addedNewAtEnd = lastSeq !== null && lastSeq !== prevLastSeqRef.current;
    if (prevLastSeqRef.current === null && items.length > 0) {
      el.scrollTop = el.scrollHeight;
      pinnedToBottomRef.current = true;
    } else if (addedNewAtEnd) {
      const latest = items[items.length - 1];
      if (pinnedToBottomRef.current || latest?.senderId === currentUserId) {
        el.scrollTop = el.scrollHeight;
        pinnedToBottomRef.current = true;
        setHasUnseenBelow(false);
      } else {
        setHasUnseenBelow(true);
      }
    }

    prevFirstSeqRef.current = firstSeq;
    prevLastSeqRef.current = lastSeq;
  }, [items, firstSeq, lastSeq, currentUserId]);

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const pinned = distanceFromBottom <= 40;
    pinnedToBottomRef.current = pinned;
    if (pinned) setHasUnseenBelow(false);
  };

  const jumpToBottom = () => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    pinnedToBottomRef.current = true;
    setHasUnseenBelow(false);
  };

  const handleLoadOlder = () => {
    const el = listRef.current;
    if (el) {
      preserveScrollRef.current = { scrollHeight: el.scrollHeight, scrollTop: el.scrollTop };
    }
    void onLoadOlder();
  };

  const normalizedDraft = draft.replace(/\r\n?/gu, '\n');
  const trimmedLength = [...normalizedDraft.trim()].length;
  const overLimit = trimmedLength > VOICE_CHAT_MAX_BODY_LENGTH;
  const hasFileMedia = draftAttachments.length > 0 || stagedAttachments.length > 0;
  const hasVoiceMedia = Boolean(voice.draft || stagedVoiceId);
  const hasContent = trimmedLength > 0 || hasFileMedia || hasVoiceMedia;
  const busy = roomState.sending || mediaBusy || attachments.processing || voice.requesting;
  const canSend = !disabled && !busy && !voice.recording && hasContent && !overLimit;

  const insertEmoji = (emoji: string) => {
    const input = textareaRef.current;
    const activeInTextarea = Boolean(input && document.activeElement === input);
    const fallbackPos = draft.length;
    const start = activeInTextarea && input ? (input.selectionStart ?? fallbackPos) : selectionRef.current.start;
    const end = activeInTextarea && input ? (input.selectionEnd ?? start) : selectionRef.current.end;
    const clampedStart = Math.max(0, Math.min(start, draft.length));
    const clampedEnd = Math.max(clampedStart, Math.min(end, draft.length));
    const next = draft.slice(0, clampedStart) + emoji + draft.slice(clampedEnd);
    const caret = clampedStart + emoji.length;
    selectionRef.current = { start: caret, end: caret };
    pendingCaretRef.current = caret;
    onDraftChange(next);
  };

  const submitMessage = async () => {
    if (!canSend) return;
    setMediaError(null);
    pinnedToBottomRef.current = true;
    let nextAttachmentIds = stagedAttachments.map((item) => item.id);
    let nextVoiceId = stagedVoiceId;

    if (draftAttachments.length > 0 || (voice.draft && !stagedVoiceId)) {
      if (!onUploadAttachment) {
        setMediaError('Media uploads require a connected session.');
        return;
      }
      setMediaBusy(true);
      const controller = new AbortController();
      try {
        if (draftAttachments.length > 0) {
          const uploaded = await attachments.prepareForSend();
          const combined = [...stagedAttachments, ...uploaded];
          setStagedAttachments(combined);
          nextAttachmentIds = combined.map((item) => item.id);
        }
        if (voice.draft && !nextVoiceId) {
          const inspected = await inspectVoiceAudio(voice.draft.blob, controller.signal);
          const ext = VOICE_EXTENSION_BY_MIME[inspected.mimeType] ?? inspected.extension;
          const file = new File([voice.draft.blob], `voice-message.${ext}`, { type: inspected.mimeType });
          const uploadedVoice = await onUploadAttachment(file, controller.signal, inspected.durationSeconds);
          setStagedVoiceId(uploadedVoice.id);
          nextVoiceId = uploadedVoice.id;
        }
      } catch (failure) {
        setMediaBusy(false);
        setMediaError(failure instanceof Error ? failure.message : 'Media could not be uploaded. Try again.');
        return;
      }
      setMediaBusy(false);
    }

    const ok = await onSend(
      normalizedDraft,
      nextAttachmentIds.length || nextVoiceId
        ? {
          ...(nextAttachmentIds.length ? { attachmentIds: nextAttachmentIds } : {}),
          ...(nextVoiceId ? { voiceAttachmentId: nextVoiceId } : {}),
        }
        : undefined,
    );
    if (ok) {
      selectionRef.current = { start: 0, end: 0 };
      pendingCaretRef.current = null;
      clearAccepted();
      clearVoiceDraft();
      setStagedAttachments([]);
      setStagedVoiceId(null);
      setMediaError(null);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitMessage();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitMessage();
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (disabled || busy) return;
    const images = extractClipboardImages(event.clipboardData);
    if (images.length) {
      event.preventDefault();
      void attachments.addFiles(images);
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLElement>) => {
    if (disabled || !event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!dragDepthRef.current) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    dragDepthRef.current = 0;
    setDragActive(false);
    if (disabled || busy) return;
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (files.length) {
      event.preventDefault();
      void attachments.addFiles(files);
    }
  };

  const composerError = overLimit
    ? `Messages must be ${VOICE_CHAT_MAX_BODY_LENGTH} characters or fewer.`
    : roomState.sendError || mediaError || attachments.error || voice.error;

  return (
    <aside
      ref={asideRef}
      id="voice-room-chat-panel"
      className="voice-chat-sidebar chat-attachment-drop-target"
      aria-label={`${room.name} chat`}
      onDragEnter={handleDragEnter}
      onDragOver={(event) => {
        if (!disabled && event.dataTransfer?.types?.includes('Files')) event.preventDefault();
      }}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {dragActive && <div className="chat-attachment-drop-overlay" aria-hidden="true">Drop files to attach</div>}

      <header className="voice-chat-header" onKeyDown={(event) => {
        if (event.key === 'Escape' && securityOpen) {
          event.preventDefault();
          setSecurityOpen(false);
          securityTriggerRef.current?.focus({ preventScroll: true });
        }
      }}>
        <div className="voice-chat-header-title">
          <MessageSquare size={15} aria-hidden="true" />
          <h2>{room.name}</h2>
          <button ref={securityTriggerRef} type="button" className="voice-chat-security-toggle"
            aria-label="Room chat security information" aria-expanded={securityOpen} aria-controls="voice-chat-security-details"
            title="About Voice Room Chat privacy" onClick={() => setSecurityOpen((prev) => !prev)}>
            <Info size={14} aria-hidden="true" />
          </button>
        </div>
        <button
          type="button"
          className="voice-chat-close"
          aria-label="Close room chat"
          title="Close room chat"
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
        {securityOpen && (
          <p id="voice-chat-security-details" className="voice-chat-security-detail" role="note" tabIndex={0}>
            Voice Room Chat messages are not end-to-end encrypted. Messages and supported media are stored on the server.
          </p>
        )}
      </header>

      <div className="voice-chat-body">
        <div
          ref={listRef}
          className="voice-chat-messages"
          role="log"
          aria-label={`${room.name} messages`}
          aria-live="polite"
          onScroll={handleScroll}
        >
          {!chatEnabled && (
            <p className="voice-chat-status" role="status">
              Room chat is unavailable without a connected account session.
            </p>
          )}

          {chatEnabled && roomState.deleted && (
            <p className="voice-chat-error-banner" role="alert">
              This voice room no longer exists. Messaging is disabled.
            </p>
          )}

          {chatEnabled && roomState.loading && items.length === 0 && (
            <p className="voice-chat-status" role="status">Loading messages…</p>
          )}

          {chatEnabled && !roomState.loading && roomState.error && items.length === 0 && !roomState.deleted && (
            <div className="voice-chat-error-state" role="alert">
              <p>{roomState.error}</p>
              <Button size="sm" variant="outline" onClick={() => void onRetry()}>
                Retry
              </Button>
            </div>
          )}

          {chatEnabled && !roomState.loading && !roomState.error && !roomState.deleted && roomState.loaded && items.length === 0 && (
            <p className="voice-chat-empty" role="status">
              No messages in {room.name} yet. Say hello!
            </p>
          )}

          {roomState.hasMoreOlder && (
            <div className="voice-chat-older-bar">
              <Button
                size="sm"
                variant="outline"
                loading={roomState.loadingOlder}
                disabled={roomState.loadingOlder}
                onClick={handleLoadOlder}
              >
                {roomState.loadingOlder ? 'Loading older…' : 'Load older messages'}
              </Button>
            </div>
          )}

          {items.length > 0 && (
            <ul className="voice-chat-list" aria-label="Room chat messages">
              {items.map((message, index) => {
                const date = messageDates[index];
                const startsDate = date && date.key !== messageDates[index - 1]?.key;
                const isOwn = message.senderId === currentUserId;
                const resolvedProfile = profileDirectory?.[message.senderId];
                const authorName = resolvedProfile?.displayName?.trim() || message.senderName?.trim() || 'Member';
                const authorAvatar = resolvedProfile?.avatar ?? message.senderAvatar ?? 'initials';
                const authorAvatarUrl = resolvedProfile && resolvedProfile.avatarUrl !== undefined
                  ? resolvedProfile.avatarUrl
                  : (message.senderAvatarUrl ?? null);
                const hasMedia = Boolean((message.attachments && message.attachments.length > 0) || message.voice);
                const canEdit = Boolean(isOwn && !message.deleted && !roomState.deleted && chatEnabled && onEditMessage && !hasMedia);
                const canDelete = Boolean(isOwn && !message.deleted && !roomState.deleted && chatEnabled && onDeleteMessage);
                const canShowMenu = canEdit || canDelete;
                const isMenuOpen = menuOpenId === message.id;
                const isEditing = editingId === message.id && canEdit;

                return (
                  <Fragment key={message.id}>
                  {startsDate && <MessageDateSeparator as="li" date={date} />}
                  <li
                    className={`voice-chat-item ${isOwn ? 'is-own' : 'is-incoming'} ${message.deleted ? 'is-deleted' : ''}`.trim()}
                    data-message-id={message.id}
                    data-own={isOwn ? 'true' : 'false'}
                  >
                    <div className="voice-chat-item-meta">
                      <div className="voice-chat-author-wrap">
                        <ProfileAvatar
                          displayName={authorName}
                          avatar={authorAvatar}
                          avatarUrl={authorAvatarUrl}
                          size="sm"
                          className="voice-chat-avatar"
                        />
                        <span className="voice-chat-author">{authorName}</span>
                      </div>
                      <div className="voice-chat-meta-right">
                        <time dateTime={message.createdAt} title={formatFullTime(message.createdAt)}>
                          {formatMessageTime(message.createdAt)}
                        </time>
                        {message.editedAt && !message.deleted && (
                          <span className="voice-chat-edited" title={`Edited ${formatFullTime(message.editedAt)}`}>
                            (edited)
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="voice-chat-message-row">
                      {canShowMenu && (
                        <div className="voice-chat-actions">
                          <button
                            type="button"
                            className="voice-chat-action-btn"
                            aria-label="More actions"
                            aria-haspopup="menu"
                            aria-expanded={isMenuOpen}
                            aria-controls={isMenuOpen ? `voice-chat-menu-${message.id}` : undefined}
                            title="More actions"
                            disabled={isEditing}
                            onClick={(event) => {
                              actionMenuTriggerRef.current = event.currentTarget;
                              setEmojiOpen(false);
                              setMenuOpenId(isMenuOpen ? null : message.id);
                            }}
                          >
                            <MoreHorizontal size={16} aria-hidden="true" />
                          </button>
                        </div>
                      )}
                      <div className="voice-chat-content-wrap">
                        {message.deleted ? (
                          <p className="voice-chat-text is-deleted">Message deleted.</p>
                        ) : isEditing ? (
                          <div className="voice-chat-edit-box">
                            <textarea
                              className="voice-chat-edit-textarea"
                              aria-label="Edit message"
                              rows={2}
                              value={editDraft}
                              disabled={savingEdit}
                              autoFocus
                              onChange={(event) => {
                                setEditDraft(event.target.value);
                                setEditError(null);
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                                  event.preventDefault();
                                  void submitEdit(message.id);
                                } else if (event.key === 'Escape' && !editLock.current) {
                                  event.preventDefault();
                                  finishEditing();
                                }
                              }}
                            />
                            <div className="voice-chat-edit-controls">
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                aria-label="Save edit"
                                loading={savingEdit}
                                disabled={savingEdit || !editDraft.trim()}
                                onClick={() => void submitEdit(message.id)}
                                leadingIcon={<Check size={13} aria-hidden="true" />}
                              >
                                Save
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                aria-label="Cancel edit"
                                disabled={savingEdit}
                                onClick={finishEditing}
                                leadingIcon={<X size={13} aria-hidden="true" />}
                              >
                                Cancel
                              </Button>
                            </div>
                            {editError && (
                              <p className="voice-chat-send-error" role="alert">
                                {editError}
                              </p>
                            )}
                          </div>
                        ) : (
                          <>
                            {message.body && <p className={`voice-chat-text${!hasMedia && isEmojiOnlyMessage(message.body) ? ' is-emoji-only' : ''}`}>{message.body}</p>}
                            {message.attachments && message.attachments.length > 0 && (
                              <div className="voice-chat-media-list">
                                {message.attachments.map((attachment) => (
                                  <MessageAttachmentView
                                    key={attachment.id}
                                    attachment={attachment}
                                    fetchRemoteBlob={onFetchAttachment}
                                  />
                                ))}
                              </div>
                            )}
                            {message.voice && (
                              <div className="voice-chat-voice-item">
                                <VoiceMessageView
                                  voice={message.voice}
                                  senderName={authorName}
                                  ownerId={currentUserId}
                                  conversationId={room.id}
                                  fetchRemoteBlob={onFetchAttachment}
                                />
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                  </Fragment>
                );
              })}
            </ul>
          )}

          {roomState.error && items.length > 0 && !roomState.deleted && (
            <div className="voice-chat-inline-error" role="alert">
              <span>{roomState.error}</span>
              <Button size="sm" variant="ghost" onClick={() => void onRetry()}>
                Retry
              </Button>
            </div>
          )}
        </div>

        {hasUnseenBelow && (
          <button type="button" className="voice-chat-jump" onClick={jumpToBottom}>
            <ArrowDown size={13} aria-hidden="true" />
            New messages
          </button>
        )}
      </div>

      {menuMessage && (canEditMenu || canDeleteMenu) && (
        <div
          id={`voice-chat-menu-${menuMessage.id}`}
          ref={actionMenuPanelRef}
          className="voice-chat-menu"
          role="menu"
          aria-label="Message actions"
          onKeyDown={handleMenuKeyDown}
        >
          {canEditMenu && (
            <button
              type="button"
              role="menuitem"
              className="voice-chat-menu-item"
              disabled={savingEdit}
              onClick={() => {
                setEditingId(menuMessage.id);
                setEditDraft(menuMessage.body);
                setEditError(null);
                closeActionMenu();
              }}
            >
              <Edit2 size={16} aria-hidden="true" /> Edit
            </button>
          )}
          {canDeleteMenu && (
            <button
              type="button"
              role="menuitem"
              className="voice-chat-menu-item is-danger"
              disabled={deleting}
              onClick={() => {
                closeActionMenu(true);
                setDeleteError(null);
                setConfirmDeleteMessage(menuMessage);
              }}
            >
              <Trash2 size={16} aria-hidden="true" /> Delete
            </button>
          )}
        </div>
      )}

      <form className="voice-chat-composer" onSubmit={handleSubmit}>
        <input
          ref={fileInputRef}
          type="file"
          accept={ATTACHMENT_ACCEPT}
          multiple
          hidden
          aria-label="Choose attachments"
          disabled={disabled || busy}
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (files.length) void attachments.addFiles(files);
          }}
        />

        {(draftAttachments.length > 0 || stagedAttachments.length > 0 || voice.recording || voice.draft || stagedVoiceId) && (
          <div className="composer-attachments-preview voice-chat-drafts-preview">
            {draftAttachments.map((item) => (
              <div key={item.attachment.id} className="composer-attachment-item">
                <MessageAttachmentView attachment={item.attachment} previewUrl={item.previewUrl} compact />
                <button
                  type="button"
                  className="composer-attachment-remove"
                  aria-label={`Remove ${item.file.name}`}
                  disabled={busy}
                  onClick={() => removeAttachmentDraft(item.attachment.id)}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            ))}
            {stagedAttachments.map((item) => (
              <div key={item.id} className="voice-chat-staged-chip">
                <span>{item.name} ({formatAttachmentSize(item.sizeBytes)})</span>
                <button
                  type="button"
                  aria-label={`Remove ${item.name}`}
                  disabled={busy}
                  onClick={() => setStagedAttachments((prev) => prev.filter((entry) => entry.id !== item.id))}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            ))}
            {voice.recording && (
              <div className="voice-chat-voice-bar" role="status">
                <span className="voice-chat-rec-dot" aria-hidden="true" />
                <span>Recording {formatClock(voice.seconds)} / {formatClock(VOICE_LIMITS.maxSeconds)}</span>
                <Button size="sm" variant="outline" type="button" onClick={voice.stop} aria-label="Stop recording">
                  <Square size={12} aria-hidden="true" />
                  Stop
                </Button>
                <Button size="sm" variant="ghost" type="button" onClick={voice.cancel} aria-label="Cancel recording">
                  Cancel
                </Button>
              </div>
            )}
            {!voice.recording && voice.draft && (
              <div className="voice-chat-voice-bar">
                <audio controls preload="metadata" src={voice.draft.audioUrl} aria-label="Recorded voice message preview" />
                <span>{Math.max(1, Math.round(voice.draft.durationSeconds))}s</span>
                <button
                  type="button"
                  className="voice-chat-voice-remove"
                  aria-label="Remove voice message"
                  disabled={busy}
                  onClick={() => {
                    voice.clearDraft();
                    setStagedVoiceId(null);
                  }}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </div>
            )}
            {!voice.draft && stagedVoiceId && (
              <div className="voice-chat-staged-chip">
                <span>Voice recording ready to retry</span>
                <button
                  type="button"
                  aria-label="Remove voice message"
                  disabled={busy}
                  onClick={() => setStagedVoiceId(null)}
                >
                  <X size={12} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}

        {composerError && (
          <p className="voice-chat-send-error" role="alert">
            {composerError}
          </p>
        )}

        <div className="composer-dock voice-chat-dock">
          <div className="voice-chat-dock-tools">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="composer-icon-button voice-chat-tool-btn"
              aria-label="Attach files"
              title={`Attach files (${ATTACHMENT_HINT})`}
              disabled={disabled || busy || !onUploadAttachment}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={16} aria-hidden="true" />
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="composer-icon-button voice-chat-tool-btn"
              aria-label={voice.recording ? 'Stop voice recording' : 'Record voice message'}
              data-recording={voice.recording ? 'true' : 'false'}
              title={voice.recording ? 'Stop voice recording' : 'Record voice message'}
              disabled={disabled || busy || !onUploadAttachment}
              onClick={() => {
                if (voice.recording) voice.stop();
                else void voice.start();
              }}
            >
              {voice.recording ? <Square size={15} aria-hidden="true" /> : <Mic size={16} aria-hidden="true" />}
            </Button>
            <div className="composer-emoji-wrap">
              <Button
                ref={emojiTriggerRef}
                type="button"
                size="sm"
                variant="ghost"
                className="composer-icon-button voice-chat-tool-btn"
                aria-label="Choose emoji"
                aria-expanded={emojiOpen}
                aria-haspopup="dialog"
                disabled={disabled || busy}
                onClick={() => {
                  if (emojiOpen) {
                    setEmojiOpen(false);
                  } else {
                    syncSelection();
                    setMenuOpenId(null);
                    setEmojiOpen(true);
                  }
                }}
              >
                <Smile size={16} aria-hidden="true" />
              </Button>
              {emojiOpen && (
                <div
                  ref={emojiPanelRef}
                  className="composer-emoji-popover voice-chat-emoji-popover"
                  role="dialog"
                  aria-label="Emoji picker"
                >
                  <EmojiPicker
                    onSelect={insertEmoji}
                    onClose={() => closeEmoji(true)}
                    disabled={disabled || busy}
                  />
                </div>
              )}
            </div>
          </div>
          <textarea
            ref={textareaRef}
            className="voice-chat-textarea"
            rows={1}
            value={draft}
            disabled={disabled}
            placeholder={roomState.deleted ? 'Room unavailable' : `Message #${room.name}`}
            aria-label={`Message ${room.name}`}
            onChange={(event) => {
              syncSelection(event.currentTarget);
              onDraftChange(event.target.value);
            }}
            onClick={(event) => syncSelection(event.currentTarget)}
            onKeyUp={(event) => syncSelection(event.currentTarget)}
            onSelect={(event) => syncSelection(event.currentTarget)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
          />
          <Button
            type="submit"
            size="sm"
            variant="ghost"
            className="composer-send voice-chat-send-btn"
            disabled={!canSend}
            loading={roomState.sending || mediaBusy || attachments.processing}
            aria-label="Send message"
            title="Send message"
            leadingIcon={<Send size={15} aria-hidden="true" />}
          />
        </div>

        <div className="voice-chat-composer-meta">
          <span>Enter to send · Shift+Enter for newline</span>
          {trimmedLength >= 1600 && (
            <span className={overLimit ? 'is-over-limit' : ''}>
              {trimmedLength}/{VOICE_CHAT_MAX_BODY_LENGTH}
            </span>
          )}
        </div>
      </form>

      <Dialog
        open={Boolean(confirmDeleteMessage)}
        onOpenChange={(open) => {
          if (!open && !deleteLock.current) {
            setConfirmDeleteMessage(null);
            setDeleteError(null);
          }
        }}
        title="Delete message?"
        closeLabel="Cancel delete"
        className="unsend-dialog"
        dismissible={!deleting}
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              disabled={deleting}
              onClick={() => {
                setConfirmDeleteMessage(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              loading={deleting}
              disabled={!confirmDeleteMessage || deleting}
              onClick={() => void confirmDelete()}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="ui-dialog-description">
          {confirmDeleteMessage && (confirmDeleteMessage.attachments?.length || confirmDeleteMessage.voice)
            ? 'This message and its attached files or voice recording will be removed from this voice room chat for all participants.'
            : 'This message will be removed from this voice room chat for all participants.'}
        </p>
        {deleteError && (
          <p className="composer-error" role="alert">
            {deleteError}
          </p>
        )}
      </Dialog>
    </aside>
  );
}
