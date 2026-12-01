'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { Trash2 } from 'lucide-react';
import { Button, Dialog } from '@/components/ui';
import { ApiError, safeApiMessage, type SessionApi } from '@/api/sessionApi';
import type { PersistenceAck, SecureMessagingSession } from '@/security/e2ee/session';
import { E2eeError } from '@/security/e2ee/model';
import type { RemoteGroup, RemoteGroupMember } from '@/groups/groupModel';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { PROFILE_AVATARS } from '@/profiles/profileModel';
import type { GroupMessagingSession, GroupDecryptedRow } from '@/groups/groupSession';
import { presentGroupMessages } from '@/groups/groupChatPresentation';
import { GroupRealtime } from '@/groups/groupRealtime';
import type { GroupMessageEnvelope } from '@/groups/groupCrypto';
import { signGroupRealtimeProof } from '@/groups/groupCrypto';
import { SocketFailure } from '@/realtime/authenticatedProtocol';
import { AuthenticatedAttachments } from '@/messaging/authenticatedAttachments';
import { AuthenticatedReactions, type ReactionState } from '@/messaging/authenticatedReactions';
import { AuthenticatedPins, type AuthenticatedPinState } from '@/messaging/authenticatedPins';
import type { GroupStoredMessage } from '@/groups/groupApi';
import { EncryptedAttachmentContext } from '@/messaging/EncryptedAttachmentContext';
import { decodeAuthenticatedContent, encodeAuthenticatedContent, type EncryptedReplyReference } from '@/messaging/authenticatedContent';
import { GROUP_MESSAGING_CAPABILITIES } from '@/messaging/messagingCapabilities';
import { useLocalHiddenMessages } from '@/hooks/useLocalHiddenMessages';
import { useChatFileDrop } from '@/hooks/useChatFileDrop';
import { useConversationBuzz } from '@/hooks/useConversationBuzz';
import { ActivityToast } from '@/components/messenger/ActivityToast';
import type { BuzzEvent } from '../../../../shared/buzz';
import { ConversationHeader } from '@/components/messenger/ConversationHeader';
import { MessageList } from '@/components/messenger/MessageList';
import { ReplyPreview } from '@/components/messenger/ReplyPreview';
import { ForwardDialog, type ForwardTarget } from '@/components/messenger/ForwardDialog';
import { AuthenticatedForwarding, canForwardAuthenticatedMessage } from '@/messaging/authenticatedForwarding';
import { useOptimisticText } from '@/components/messenger/useOptimisticText';
import { MessageComposer, type MessageComposerSendExtras } from '@/components/messenger/MessageComposer';
import { AttachmentDownloadLink } from '@/components/messenger/AttachmentDownloadLink';
import type { MessageAttachment } from '@/messaging/messageModel';
import { getAttachmentRule } from '../../../../shared/attachmentPolicy';
import type { EncryptedAttachmentManifest } from '../../../../shared/encryptedAttachments';
import { getConversationTheme, type ConversationThemeId } from '../../../../shared/conversationThemes';
import { GROUP_EDIT_LIMIT } from '../../../../shared/groupMessageEdits';
import { measureMessageStage } from '@/messaging/messageTiming';
import styles from './GroupChat.module.css';

const formatBytes = (value: number) => value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB`
  : value >= 1024 ? `${Math.round(value / 1024)} KB` : `${value} B`;
const emptyReactions: ReactionState = { records: {}, saving: {}, errors: {} };
const reactionFallback = () => emptyReactions;
const emptyPins: AuthenticatedPinState<GroupStoredMessage> = { collections: {}, rows: {}, saving: {}, errors: {} };
const pinFallback = () => emptyPins;
const noPinnedRows: GroupDecryptedRow[] = [];
const noSubscription = () => () => {};

export function GroupChat({ secure, groupSession, api, group, currentUserId, displayName, active, actions, onBack, backButtonRef, sharedFilesTarget,
  draft, onDraftChange, onRestoreDraft, reply, onReplyChange, onRead, members, groups, themeId, nicknames, onPreferencesChanged }: {
  secure: SecureMessagingSession; groupSession: GroupMessagingSession; api: SessionApi; group: RemoteGroup; currentUserId: string; displayName: string; active: boolean;
  actions?: ReactNode;
  onBack?: () => void;
  backButtonRef?: Ref<HTMLButtonElement>;
  sharedFilesTarget?: HTMLElement | null;
  draft: string;
  onDraftChange(value: string): void;
  onRestoreDraft(value: string): void;
  reply: EncryptedReplyReference | null;
  onReplyChange(reference: EncryptedReplyReference | null): void;
  onRead(): void;
  members: readonly RemoteGroupMember[];
  groups: readonly RemoteGroup[];
  themeId: ConversationThemeId;
  nicknames: Record<string, string> | undefined;
  onPreferencesChanged(): void;
}) {
  const reader = useMemo(() => new AuthenticatedAttachments(api, group.id), [api, group.id]);
  const localHidden = useLocalHiddenMessages(currentUserId);
  const [rows, setRows] = useState<GroupDecryptedRow[]>([]);
  const [receiptTarget, setReceiptTarget] = useState<string | null>(null);
  const [receipts, setReceipts] = useState<{ userId: string; status: 'delivered' | 'read' }[] | null>(null);
  const [receiptError, setReceiptError] = useState('');
  const [incomingBuzz, setIncomingBuzz] = useState<BuzzEvent>();
  const [typing, setTyping] = useState<Record<string, string>>({});
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [reactions, setReactions] = useState<AuthenticatedReactions | null>(null);
  const reactionState = useSyncExternalStore(reactions?.subscribe ?? noSubscription, reactions?.getSnapshot ?? reactionFallback, reactionFallback);
  const [pins, setPins] = useState<AuthenticatedPins<GroupStoredMessage> | null>(null);
  const pinState = useSyncExternalStore(pins?.subscribe ?? noSubscription, pins?.getSnapshot ?? pinFallback, pinFallback);
  const { begin: beginOptimistic, settle: settleOptimistic, discard: discardOptimistic, merge: mergeOptimistic } = useOptimisticText();
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [historyReady, setHistoryReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [forwardMessageId, setForwardMessageId] = useState<string | null>(null);
  const [directTargets, setDirectTargets] = useState<ForwardTarget[]>([]);
  const forwardingGroups = useRef(groups);
  forwardingGroups.current = groups;
  const [liveConnected, setLiveConnected] = useState(false);
  const [pendingBlocked, setPendingBlocked] = useState(false);
  const [pendingBusy, setPendingBusy] = useState(false);
  const alive = useRef(true);
  const sequence = useRef(0);
  const realtime = useRef<GroupRealtime | null>(null);
  const sendBuzz = useCallback((id: string) => realtime.current?.buzz(id) ?? Promise.reject(new Error('Group realtime is offline')), []);
  const buzz = useConversationBuzz(incomingBuzz, active, sendBuzz);
  const liveLoad = useRef<(() => void) | null>(null);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [attachmentLimit, setAttachmentLimit] = useState<number | null>(null);
  const [attachmentError, setAttachmentError] = useState('');
  const enrollmentBlocked = loadError === 'enrollment_required';

  useEffect(() => {
    const store = new AuthenticatedReactions(api);
    setReactions(store);
    return () => store.dispose();
  }, [api]);

  const refreshReactions = useCallback(() => { void reactions?.refresh(group.id).catch(() => {}); }, [group.id, reactions]);
  const refreshPins = useCallback(() => { void pins?.refresh(group.id).catch(() => {}); }, [group.id, pins]);

  useEffect(() => {
    // Same proactive storage probe as direct chat: without the encrypted file service the
    // composer keeps text sending while attachment and voice controls stay disabled.
    if (!active || !api.binary) return;
    let cancelled = false;
    setAttachmentLimit(null); setAttachmentError('');
    void api.request('/api/attachments/limits').then(value => {
      const limit = value as { v: number; maxCiphertextBytes: number };
      if (limit?.v !== 1 || !Number.isSafeInteger(limit.maxCiphertextBytes) || limit.maxCiphertextBytes < 17) throw new Error('Encrypted attachment storage is unavailable.');
      if (!cancelled) setAttachmentLimit(limit.maxCiphertextBytes);
    }).catch(() => { if (!cancelled) setAttachmentError('Encrypted file storage is unavailable. Text messaging is still available.'); });
    return () => { cancelled = true; };
  }, [active, api]);

  const chatCapabilities = useMemo(() => ({ ...GROUP_MESSAGING_CAPABILITIES, buzz: liveConnected,
    attachments: attachmentLimit !== null, voiceMessages: attachmentLimit !== null }), [attachmentLimit, liveConnected]);
  const drop = useChatFileDrop(group.id, chatCapabilities.attachments && !pendingBlocked && !sending && active && !enrollmentBlocked);

  const instance = useCallback(() => groupSession, [groupSession]);

  const forwarding = useMemo(() => new AuthenticatedForwarding(secure, undefined,
    { session: instance(), includes: id => forwardingGroups.current.some(group => group.id === id && !group.archived) }), [instance, secure]);
  useEffect(() => () => forwarding.dispose(), [forwarding]);
  useEffect(() => {
    if (!forwardMessageId) return;
    let active = true;
    void secure.api.conversations().then(result => {
      if (!active) return;
      setDirectTargets(result.items.flatMap(conversation => {
        const peer = conversation.participants.find(participant => participant.id !== currentUserId);
        return conversation.interactionAllowed && peer ? [{ id: conversation.id, displayName: peer.displayName }] : [];
      }));
    }).catch(() => { if (active) setDirectTargets([]); });
    return () => { active = false; };
  }, [currentUserId, forwardMessageId, secure]);

  useEffect(() => {
    const store = new AuthenticatedPins(instance());
    setPins(store);
    return () => store.dispose();
  }, [instance]);

  const load = useCallback(async (older?: string, preserveError = false) => {
    const version = ++sequence.current;
    if (older) setStatus('Loading older messages...'); else setLoading(true);
    if (!preserveError) setError('');
    try {
      const engine = instance();
      await engine.initialize();
      const history = await engine.history(group.id, older);
      if (!alive.current || sequence.current !== version) return;
      setRows(previous => older ? [...previous, ...history.items] : history.items);
      measureMessageStage('reconcile-end', history.items[0]?.message.id);
      setCursor(history.nextCursor);
      setHistoryReady(true);
      setLoadError(null);
      setStatus('');
    } catch (failure) {
      if (!alive.current || sequence.current !== version) return;
      const code = failure instanceof E2eeError ? failure.code
        : failure instanceof ApiError ? failure.code : null;
      if (failure instanceof ApiError && ['not_found', 'forbidden'].includes(failure.code)) {
        realtime.current?.revoke();
        setLiveConnected(false);
        setRows([]);
        setHistoryReady(false);
        discardOptimistic(group.id);
      }
      setLoadError(code);
      setError(code === 'enrollment_required'
        ? 'Enroll this browser from a direct chat first. Group keys are certified by your secure device.'
        : failure instanceof E2eeError ? failure.message : safeApiMessage(failure, 'Group messages could not be loaded.'));
    } finally {
      if (alive.current && sequence.current === version) setLoading(false);
    }
  }, [discardOptimistic, group.id, instance]);

  useEffect(() => {
    const lifecycle = sequence;
    alive.current = true;
    if (!active) return () => { alive.current = false; };
    setRows([]); setCursor(null); setError(''); setLoadError(null); setStatus(''); setHistoryReady(false);
    void load();
    void instance().hasPending(group.id).then(pending => { if (alive.current) setPendingBlocked(pending); }).catch(() => {});
    return () => { alive.current = false; lifecycle.current++; };
  }, [active, group.id, load, instance]);

  useEffect(() => { liveLoad.current = () => { void load(undefined, true); }; }, [load]);

  useEffect(() => () => {
    // Draft uploads are discarded by the composer; this only forgets the batch identity.
    reader.accepted();
  }, [reader]);

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const timers = typingTimers.current;
    const clearTyping = (id: string) => {
      clearTimeout(timers.get(id));
      timers.delete(id);
      setTyping(previous => {
        if (!Object.prototype.hasOwnProperty.call(previous, id)) return previous;
        const next = { ...previous };
        delete next[id];
        return next;
      });
    };
    const engine = new GroupRealtime(api, window.location.origin, {
      onMessage: async envelope => {
        if (!alive.current) return false;
        if (loadTimer.current) clearTimeout(loadTimer.current);
        loadTimer.current = setTimeout(() => liveLoad.current?.(), 0);
        let authenticated = false;
        try {
          measureMessageStage('receive-decrypt-start', envelope.id);
          await instance().decryptIncoming(envelope);
          measureMessageStage('receive-decrypt-end', envelope.id);
          authenticated = true;
        }
        catch { /* Load authorized history to present an explicit unreadable state. */ }
        return authenticated;
      },
      onKeysChanged: () => { if (alive.current) liveLoad.current?.(); },
      onDeleted: () => { if (alive.current) { liveLoad.current?.(); refreshPins(); } },
      onUpdated: () => { if (alive.current) { liveLoad.current?.(); onPreferencesChanged(); } },
      onReactions: refreshReactions,
      onPins: refreshPins,
      onEdited: () => { if (alive.current) { liveLoad.current?.(); refreshPins(); } },
      onBuzz: event => { if (alive.current) setIncomingBuzz(event); },
      onTyping: event => {
        if (!alive.current || event.userId === currentUserId) return;
        clearTyping(event.userId);
        if (!event.isTyping) return;
        setTyping(previous => ({ ...previous, [event.userId]: event.displayName }));
        timers.set(event.userId, setTimeout(() => clearTyping(event.userId), 5000));
      },
      onConnection: connected => {
        if (!alive.current) return;
        setLiveConnected(connected);
        if (connected) { liveLoad.current?.(); onPreferencesChanged(); }
      },
    }, {
      groupDeviceProof: async csrfToken => signGroupRealtimeProof(await instance().initialize(), csrfToken),
    });
    realtime.current = engine;
    engine.connect(group.id);
    return () => {
      if (loadTimer.current) { clearTimeout(loadTimer.current); loadTimer.current = null; }
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      setTyping({});
      realtime.current = null;
      engine.dispose();
    };
  }, [active, api, currentUserId, group.id, instance, onPreferencesChanged, refreshPins, refreshReactions]);

  useEffect(() => {
    if (!active) return;
    // Realtime triggers an immediate load after each persisted event; REST polling stays as the
    // bounded fallback and slows down while the socket is healthy.
    const timer = window.setInterval(() => { void load(undefined, true); }, liveConnected ? 15000 : 7000);
    return () => window.clearInterval(timer);
  }, [active, liveConnected, load]);

  const submitEnvelope = useCallback(async (envelope: GroupMessageEnvelope): Promise<PersistenceAck> => {
    const live = realtime.current;
    if (live?.connected) {
      try { return await live.send(envelope); }
      catch (failure) {
        if (failure instanceof SocketFailure && failure.permanent) throw failure;
        // Retryable live failure: the REST path uses the exact same id and bytes.
      }
    }
    const stored = await instance().api.submit(envelope);
    return { conversationId: group.id, messageId: envelope.id, status: 'sent', timestamp: stored.storedAt };
  }, [group.id, instance]);

  const send = useCallback(async (text: string, extras?: MessageComposerSendExtras): Promise<boolean> => {
    setSending(true); setError('');
    let messageId: string | undefined;
    const textOnly = !extras?.attachments?.length && !extras?.voice;
    if (textOnly) messageId = beginOptimistic(group.id, currentUserId, displayName, text);
    try {
      const engine = instance();
      await engine.initialize();
      const voice = extras?.voice;
      if (voice && !voice.attachment) {
        // A voice draft without its sealed encrypted file can never be delivered to the group.
        setError('The voice recording could not be attached. Your draft is still here.');
        return false;
      }
      const files = [...(extras?.attachments ?? []), ...(voice?.attachment ? [voice.attachment] : [])];
      let manifests: EncryptedAttachmentManifest[] = [];
      if (files.length) {
        const batch = await reader.seal(files);
        manifests = batch.manifests;
        messageId = batch.messageId;
      }
      const content = encodeAuthenticatedContent({
        text,
        ...(reply ? { reply } : {}),
        ...(manifests.length ? { attachments: manifests } : {}),
        ...(voice?.attachment ? { voice: { v: 1 as const, attachmentId: voice.attachment.id, durationSeconds: voice.durationSeconds } } : {}),
      });
      await engine.send(group.id, displayName, content, messageId, submitEnvelope);
      if (!alive.current) return true;
      if (textOnly && messageId) settleOptimistic(messageId, 'sent');
      else if (messageId) reader.accepted(messageId);
      onReplyChange(null);
      setStatus('Sent');
      void load(undefined, true);
      return true;
    } catch (failure) {
      const code = failure instanceof E2eeError ? failure.code : null;
      if (code === 'nonce_failed') reader.accepted();
      if (textOnly && text === draft.trim()) onRestoreDraft(draft);
      if (alive.current) {
        if (textOnly && messageId) settleOptimistic(messageId, 'failed');
        const cancelled = failure instanceof Error && /cancel(?:l)?ed/i.test(failure.message);
        setError(cancelled ? 'Upload cancelled. Pending files stay attached; the message was not sent.'
          : code === 'stale_epoch' ? 'Group membership or device keys changed. Refresh and try again.'
            : code === 'recipient_missing' ? 'Waiting for every current member to enroll a secure device.'
              : code === 'pending_message' ? 'An unconfirmed group message is waiting. Retry or discard it below.'
                : failure instanceof E2eeError ? failure.message : safeApiMessage(failure, 'The group message could not be sent.'));
        setStatus('');
        // A still-stored pending envelope means the outcome is uncertain or retryable; expose an
        // explicit reconcile/discard instead of silently wedging the composer.
        const stuck = await instance().hasPending(group.id).catch(() => false);
        if (alive.current && stuck) setPendingBlocked(true);
      }
      return false;
    } finally { if (alive.current) setSending(false); }
  }, [beginOptimistic, currentUserId, displayName, draft, group.id, instance, load, onReplyChange, onRestoreDraft,
    reader, reply, settleOptimistic, submitEnvelope]);

  const reconcilePending = useCallback(async () => {
    if (pendingBusy) return;
    setPendingBusy(true); setError(''); setStatus('Retrying pending group message...');
    try {
      const engine = instance();
      await engine.initialize();
      await engine.retryPending(group.id, submitEnvelope);
      if (!alive.current) return;
      setPendingBlocked(false); setStatus('Pending message reconciled');
      await load(undefined, true);
      if (alive.current) discardOptimistic(group.id);
    } catch (failure) {
      if (alive.current) {
        const code = failure instanceof E2eeError ? failure.code : null;
        setError(code === 'stale_epoch' || code === 'pending_stale'
          ? 'The pending message can no longer be delivered under the current group keys. Discard it and send it again.'
          : failure instanceof E2eeError ? failure.message : safeApiMessage(failure, 'The pending group message could not be retried.'));
        setStatus('');
        const stuck = await instance().hasPending(group.id).catch(() => false);
        if (alive.current) setPendingBlocked(stuck);
      }
    } finally { if (alive.current) setPendingBusy(false); }
  }, [discardOptimistic, group.id, instance, load, pendingBusy, submitEnvelope]);

  const discardPending = useCallback(async () => {
    try {
      await instance().discardPending(group.id);
      if (!alive.current) return;
      discardOptimistic(group.id);
      setPendingBlocked(false); setError(''); setStatus('Discarded the unconfirmed pending message.');
    } catch {
      if (alive.current) setError('The pending message could not be discarded.');
    }
  }, [discardOptimistic, group.id, instance]);

  const unsendForEveryone = useCallback(async (messageId: string): Promise<boolean> => {
    const row = rows.find(candidate => candidate.message.id === messageId);
    if (!row || row.message.senderId !== currentUserId || row.message.state !== 'active') return false;
    try {
      await instance().remove(group.id, row.message);
      await load(undefined, true);
      return true;
    } catch (failure) {
      setError(safeApiMessage(failure, 'The message could not be unsent.'));
      return false;
    }
  }, [rows, currentUserId, group.id, instance, load]);

  const deleteForMe = useCallback((messageId: string) => {
    localHidden.hide(group.id, messageId);
  }, [group.id, localHidden]);

  const isHidden = localHidden.isHidden;
  const allowMetadata = active && !group.archived && historyReady && !loadError;
  const pinnedRows = allowMetadata ? pinState.rows[group.id] ?? noPinnedRows : noPinnedRows;
  const visibleRows = useMemo(() => {
    const loaded = new Set(rows.map(row => row.message.id));
    return [...rows, ...pinnedRows.filter(row => !loaded.has(row.message.id))];
  }, [rows, pinnedRows]);
  const presented = useMemo(() => presentGroupMessages(visibleRows, isHidden), [visibleRows, isHidden]);
  useEffect(() => {
    pins?.authorize([{ id: group.id, group: true, interactionAllowed: allowMetadata, participants: [] }]);
    refreshPins();
  }, [allowMetadata, group.id, pins, refreshPins]);
  useEffect(() => {
    if (!reactions) return;
    reactions.authorize([{ id: group.id, group: true, interactionAllowed: allowMetadata,
      participants: members }]);
    reactions.watch(group.id, visibleRows.filter(row => row.message.state === 'deleted' || presented.verifiedIds.has(row.message.id)).map(row => row.message));
    refreshReactions();
  }, [allowMetadata, group.id, members, presented.verifiedIds, reactions, refreshReactions, visibleRows]);

  const toggleReaction = async (messageId: string, emoji: string) => {
    const target = visibleRows.find(row => row.message.id === messageId)?.message;
    if (!reactions || !target || target.state !== 'active' || !presented.verifiedIds.has(messageId)) return false;
    const own = reactionState.records[group.id]?.[messageId]?.actors.find(actor => actor.userId === currentUserId);
    await reactions.set(target, own?.emoji === emoji ? null : emoji);
    return true;
  };

  const pinnedIds = new Set(allowMetadata ? pinState.collections[group.id]?.items.map(item => item.message.id) : []);
  const togglePin = async (messageId: string) => {
    const target = visibleRows.find(row => row.message.id === messageId)?.message;
    if (!pins || !target || target.state !== 'active' || !presented.verifiedIds.has(messageId)) return false;
    await pins.set(target, !pinnedIds.has(messageId));
    return true;
  };
  const editMessage = async (messageId: string, text: string) => {
    const target = visibleRows.find(row => row.message.id === messageId)?.message;
    if (!allowMetadata || !target || !presented.verifiedIds.has(messageId)) return false;
    try { await instance().edit(target, text); await load(undefined, true); return true; }
    catch (failure) { setError(safeApiMessage(failure, 'Could not edit the group message.')); return false; }
  };

  const timeline = mergeOptimistic(presented.messages, group.id).map(message => {
    const record = reactionState.records[group.id]?.[message.id];
    const groups = new Map<string, string[]>();
    if (record?.state === 'active' && presented.verifiedIds.has(message.id)) {
      for (const actor of record.actors) if (actor.emoji) groups.set(actor.emoji, [...groups.get(actor.emoji) ?? [], actor.userId]);
    }
    return { ...message, senderName: nicknames?.[message.senderId] ?? message.senderName,
      isPinned: !message.isDeleted && presented.verifiedIds.has(message.id) && pinnedIds.has(message.id),
      reactions: [...groups].map(([emoji, userIds]) => ({ emoji, userIds })) };
  });
  const forwardMessage = allowMetadata ? timeline.find(message => message.id === forwardMessageId && presented.verifiedIds.has(message.id)) ?? null : null;
  const forwardTargets = [...directTargets, ...groups.filter(target => !target.archived).map(target => ({ id: target.id, displayName: target.name }))];
  const confirmForward = async (targets: string[], note: string, operationId: string) => {
    const confirmedTargets = targets.filter(id => forwardTargets.some(target => target.id === id));
    if (!forwardMessage || sending || pendingBlocked) return { failed: targets };
    setSending(true);
    try {
      const result = await forwarding.forward(forwardMessage, confirmedTargets, note, operationId, displayName, 'rest');
      return { ...result, failed: [...targets.filter(id => !confirmedTargets.includes(id)), ...result.failed] };
    } finally {
      if (alive.current) {
        setSending(false);
        setPendingBlocked(await instance().hasPending(group.id).catch(() => false));
        void load(undefined, true);
      }
    }
  };
  const confirmedReadPosition = useRef(0);
  const requestedReadPosition = useRef(0);
  const newestSequence = rows.reduce((latest, row) => Math.max(latest, row.error ? 0 : row.message.sequence), 0);
  const markRead = useCallback(() => {
    if (newestSequence <= requestedReadPosition.current || document.visibilityState !== 'visible') return;
    requestedReadPosition.current = newestSequence;
    void api.request(`/api/groups/${encodeURIComponent(group.id)}/read-position`, {
      method: 'PUT', body: { position: newestSequence },
    }).then(() => {
      confirmedReadPosition.current = Math.max(confirmedReadPosition.current, newestSequence);
      onRead();
      const seen = rows.find(row => row.message.sequence === newestSequence && row.message.state === 'active' &&
        row.message.senderId !== currentUserId && !row.error);
      if (seen) void api.request(`/api/groups/${encodeURIComponent(group.id)}/messages/${encodeURIComponent(seen.message.storageId)}/receipts`,
        { method: 'POST', body: { status: 'read' }, status: [200, 201] }).catch(() => {});
    }).catch(() => {
      if (requestedReadPosition.current === newestSequence) requestedReadPosition.current = confirmedReadPosition.current;
    });
  }, [api, currentUserId, group.id, newestSequence, onRead, rows]);
  useEffect(() => {
    if (!receiptTarget || !active) return;
    const abort = new AbortController();
    setReceipts(null);
    setReceiptError('');
    const refreshReceipts = () => {
      void api.request(`/api/groups/${encodeURIComponent(group.id)}/messages/${encodeURIComponent(receiptTarget)}/receipts`,
        { signal: abort.signal }).then(result => {
        if (!abort.signal.aborted) {
          const { items } = result as { items: { userId: string; status: 'delivered' | 'read' }[] };
          setReceipts(items);
          setReceiptError('');
        }
      }).catch(failure => {
        if (!abort.signal.aborted) {
          setReceipts(null);
          setReceiptError(safeApiMessage(failure, 'Delivery details are unavailable.'));
        }
      });
    };
    refreshReceipts();
    const timer = window.setInterval(refreshReceipts, 5000);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, [active, api, group.id, receiptTarget]);
  const replyOriginal = reply && presented.messages.find(message =>
    message.id === reply.messageId && message.senderId === reply.senderId && presented.verifiedIds.has(message.id));
  const roster = useMemo(() => new Map(members.map(member => [member.id, member])), [members]);
  const unreadableCount = useMemo(() =>
    rows.filter(row => row.error && !isHidden(row.message.conversationId, row.message.id)).length,
    [rows, isHidden]);
  const shared = useMemo(() => rows.flatMap(row => {
    if (!row.text || isHidden(group.id, row.message.id)) return [];
    const decoded = decodeAuthenticatedContent(row.text);
    if (!decoded?.attachments?.length) return [];
    if (decoded.attachments.some(manifest => manifest.conversationId !== group.id || manifest.messageId !== row.message.id ||
      manifest.senderId !== row.message.senderId)) return [];
    return decoded.attachments.map(attachment => ({ row, attachment }));
  }), [rows, group.id, isHidden]);
  const attachmentOf = (manifest: EncryptedAttachmentManifest): MessageAttachment => ({
    id: manifest.id, name: manifest.name, mimeType: manifest.mimeType, sizeBytes: manifest.size,
    type: getAttachmentRule(manifest.name)!.kind, url: '', encrypted: manifest,
  });

  return <EncryptedAttachmentContext.Provider value={reader.read}>
    <section className={`chat-window chat-attachment-drop-target ${styles.window}`} data-chat-theme={themeId}
      data-buzz-active={buzz.effectConversation === group.id} {...drop.bind} aria-label={`${group.name} encrypted group chat`}>
      {drop.dragging && <div className="chat-attachment-drop-overlay" aria-hidden="true">Drop files to attach</div>}
      <ConversationHeader name={group.name} type="group" securityStatus={null} active={active} showCalls={false}
        subtitle={`${group.memberCount} member${group.memberCount === 1 ? '' : 's'}`}
        actions={actions} {...(onBack ? { onBackToConversations: onBack } : {})}
        backButtonLabel="Back to groups" {...(backButtonRef ? { backButtonRef } : {})}
        connectionStatus={liveConnected ? 'connected' : 'disconnected'} transportMode="realtime" transitionKey={group.id}
        securePresentation={{ ready: historyReady && !loadError,
          state: loadError ? 'error' : unreadableCount > 0 ? 'warning' : historyReady ? 'verified' : 'unverified',
          label: loadError ? 'Group messages unavailable' : unreadableCount > 0 ? 'Some messages unreadable'
            : historyReady ? 'End-to-end encrypted group' : 'Checking group messages',
          details: <>
            <p>Group messages use AES-256-GCM with X25519/HPKE key wraps and an Ed25519 sender proof. File names, keys and manifests stay inside the encrypted message.</p>
            <p>Removed members cannot decrypt future messages or download new files; already downloaded content cannot be revoked. The server never receives the group key or plaintext.</p>
            {enrollmentBlocked && <p>Enroll this browser from a direct chat first. Group keys are certified by your secure device.</p>}
          </> }} />
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {status && <p role="status" className={styles.status}>{status}</p>}
      {localHidden.unavailable && <p role="status" className={styles.notice}>Local Delete for Me preferences could not be loaded. Allow browser storage to keep messages hidden on this device.</p>}
      {attachmentError && <p role="status" className={styles.notice}>{attachmentError}</p>}
      {cursor && <div className={styles.loadOlder}><Button size="sm" variant="ghost" disabled={loading} onClick={() => void load(cursor)}>Load older messages</Button></div>}
      <MessageList messages={timeline}
        currentUserId={currentUserId} currentUserName={nicknames?.[currentUserId] ?? displayName} active={active}
        transportMode="realtime" capabilities={GROUP_MESSAGING_CAPABILITIES} verifiedMessageIds={presented.verifiedIds}
        emptyState={loading && !historyReady ? { title: 'Loading messages', description: 'Checking this group’s encrypted history.' }
          : { title: 'No messages yet', description: 'Sending the first message establishes a group key epoch.' }}
        onRetryMessage={() => void reconcilePending()} canRetryMessage={() => pendingBlocked && !pendingBusy}
        onReplyMessage={message => onReplyChange({ messageId: message.id, senderId: message.senderId })}
        onReadingLatest={markRead}
        onToggleReaction={toggleReaction} reactionBusy={Boolean(reactionState.saving[group.id])}
        onTogglePin={togglePin} pinBusy={Boolean(pinState.saving[group.id])}
        onForwardMessage={message => setForwardMessageId(message.id)} canForwardMessage={canForwardAuthenticatedMessage}
        onEditMessage={editMessage} canEditMessage={allowMetadata}
        isEditEligible={message => !message.attachments?.length && !message.voice &&
          (visibleRows.find(row => row.message.id === message.id)?.message.edit?.proofs.length ?? 0) < GROUP_EDIT_LIMIT}
        onDeliveryDetails={id => setReceiptTarget(rows.find(row => row.message.id === id)?.message.storageId ?? null)}
        renderSenderAvatar={message => <ProfileAvatar displayName={message.senderName} size="sm"
          avatar={PROFILE_AVATARS.find(preset => preset.id === roster.get(message.senderId)?.avatar)?.id ?? 'initials'} />}
        confirmDeleteForMe onDeleteMessage={deleteForMe} onUnsendMessage={unsendForEveryone} />
      {pendingBlocked && <div className={styles.notice} role="status">
        <p>A group message is awaiting confirmation. Retrying preserves its encrypted bytes and ID.</p>
        <div className={styles.row}>
          <Button size="sm" disabled={pendingBusy} loading={pendingBusy} onClick={() => void reconcilePending()}>Reconcile or retry pending message</Button>
          <Button size="sm" variant="outline" leadingIcon={<Trash2 size={14} aria-hidden="true" />} disabled={pendingBusy} onClick={() => void discardPending()}>Discard pending message</Button>
        </div>
      </div>}
      {reply && <ReplyPreview message={replyOriginal || { senderName: 'a message', content: 'Original message unavailable.' }}
        onCancel={() => onReplyChange(null)} />}
      {Object.keys(typing).length > 0 && <p role="status" className={styles.status}>
        {Object.entries(typing).map(([id, name]) => nicknames?.[id] ?? name).join(', ')} typing…
      </p>}
      {buzz.notice && active && <ActivityToast id={buzz.notice} text={buzz.notice} kind="buzz" onDismiss={buzz.dismiss} />}
      <MessageComposer conversationName={group.name} messageCount={presented.messages.length}
        disabled={pendingBlocked || enrollmentBlocked || loadError === 'forbidden' || loadError === 'not_found'}
        draftValue={draft} onDraftChange={onDraftChange} quickEmoji={getConversationTheme(themeId).quickEmoji}
        clearTextWhileSending
        isSending={sending} buzzBusy={buzz.busy} onBuzz={() => void buzz.sendBuzz(group.id)} active={active} capabilities={chatCapabilities}
        onTypingActivity={() => realtime.current?.typing()} onTypingStop={() => realtime.current?.stopTyping()}
        demoNotice={attachmentLimit ? `File limit: ${Math.floor(attachmentLimit / 1024 / 1024)} MB including encryption overhead.` : ''}
        uploadAttachment={reader.upload} discardAttachment={reader.discard} attachmentActionLabel="Encrypting and uploading"
        prepareVoice={reader.uploadVoice} {...(drop.files ? { droppedFiles: drop.files } : {})} onSend={send} />
      {active && receiptTarget && <Dialog open onOpenChange={open => { if (!open) setReceiptTarget(null); }} title="Delivery details">
        {receiptError ? <p role="alert">{receiptError}</p> : !receipts ? <p role="status">Loading delivery details…</p>
          : !receipts.length ? <p>No delivery receipts yet.</p> : <ul>{[...new Set(receipts.map(receipt => receipt.userId))].map(userId => {
            const user = roster.get(userId);
            const status = receipts.some(receipt => receipt.userId === userId && receipt.status === 'read') ? 'Read' : 'Delivered';
            return <li key={userId}>{nicknames?.[userId] ?? user?.displayName ?? user?.username ?? 'Group member'} · {status}</li>;
          })}</ul>}
      </Dialog>}
      <ForwardDialog message={forwardMessage} conversations={forwardTargets} onClose={() => setForwardMessageId(null)}
        onConfirm={confirmForward} onRelease={forwarding.release} />
      {sharedFilesTarget && createPortal(shared.length ? (
        <ul className={styles.files}>{shared.map(({ row, attachment }) => <li key={`${row.message.storageId}:${attachment.id}`}>
          <AttachmentDownloadLink attachment={attachmentOf(attachment)} url="#" label={`Download ${attachment.name}`}>
            <span className={styles.fileName}>{attachment.name}</span>
          </AttachmentDownloadLink>
          <span className={styles.muted}>{row.message.senderName} · {formatBytes(attachment.size)}</span>
        </li>)}</ul>
      ) : <p className={styles.muted}>No attachments in the loaded messages.</p>, sharedFilesTarget)}
    </section>
  </EncryptedAttachmentContext.Provider>;
}
