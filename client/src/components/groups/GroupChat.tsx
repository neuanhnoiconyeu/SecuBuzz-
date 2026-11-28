'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Paperclip, RefreshCw, Send, Trash2, X } from 'lucide-react';
import { Button, TextArea } from '@/components/ui';
import { ApiError, safeApiMessage, type SessionApi } from '@/api/sessionApi';
import type { PersistenceAck, SecureMessagingSession } from '@/security/e2ee/session';
import { E2eeError } from '@/security/e2ee/model';
import type { RemoteGroup } from '@/groups/groupModel';
import { GroupMessagingSession, type GroupDecryptedRow } from '@/groups/groupSession';
import { GroupRealtime } from '@/groups/groupRealtime';
import type { GroupMessageEnvelope } from '@/groups/groupCrypto';
import { signGroupRealtimeProof } from '@/groups/groupCrypto';
import { SocketFailure } from '@/realtime/authenticatedProtocol';
import { AuthenticatedAttachments } from '@/messaging/authenticatedAttachments';
import { EncryptedAttachmentContext } from '@/messaging/EncryptedAttachmentContext';
import { decodeAuthenticatedContent, encodeAuthenticatedContent } from '@/messaging/authenticatedContent';
import { AttachmentDownloadLink } from '@/components/messenger/AttachmentDownloadLink';
import type { MessageAttachment } from '@/messaging/messageModel';
import { getAttachmentRule } from '../../../../shared/attachmentPolicy';
import type { EncryptedAttachmentManifest } from '../../../../shared/encryptedAttachments';
import styles from './GroupChat.module.css';

const formatTime = (value: string) => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toLocaleString() : value;
};
const formatBytes = (value: number) => value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB`
  : value >= 1024 ? `${Math.round(value / 1024)} KB` : `${value} B`;

export function GroupChat({ secure, api, group, currentUserId, displayName, active }: {
  secure: SecureMessagingSession; api: SessionApi; group: RemoteGroup; currentUserId: string; displayName: string; active: boolean;
}) {
  const session = useRef<GroupMessagingSession | null>(null);
  const reader = useMemo(() => new AuthenticatedAttachments(api, group.id), [api, group.id]);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [rows, setRows] = useState<GroupDecryptedRow[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const alive = useRef(true);
  const sequence = useRef(0);
  const realtime = useRef<GroupRealtime | null>(null);
  const liveLoad = useRef<(() => void) | null>(null);
  const loadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uploadAbort = useRef<AbortController | null>(null);
  const uploadedRef = useRef<MessageAttachment[]>([]);
  const [uploadProgress, setUploadProgress] = useState('');
  const [pendingBlocked, setPendingBlocked] = useState(false);

  const instance = useCallback(() => {
    if (!session.current) session.current = new GroupMessagingSession(secure, api);
    return session.current;
  }, [api, secure]);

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
      setCursor(history.nextCursor);
      setStatus('');
    } catch (failure) {
      if (!alive.current || sequence.current !== version) return;
      const code = failure instanceof E2eeError ? failure.code : null;
      if (failure instanceof ApiError && ['not_found', 'forbidden'].includes(failure.code)) {
        realtime.current?.revoke();
        setLiveConnected(false);
      }
      setError(code === 'enrollment_required'
        ? 'Enroll this browser from a direct chat first. Group keys are certified by your secure device.'
        : failure instanceof E2eeError ? failure.message : safeApiMessage(failure, 'Group messages could not be loaded.'));
    } finally {
      if (alive.current && sequence.current === version) setLoading(false);
    }
  }, [group.id, instance]);

  useEffect(() => {
    alive.current = true;
    if (!active) return () => { alive.current = false; };
    setRows([]); setCursor(null); setDraft(''); setFiles([]); setError(''); setStatus('');
    void load();
    void instance().hasPending(group.id).then(pending => { if (alive.current) setPendingBlocked(pending); }).catch(() => {});
    return () => { alive.current = false; };
  }, [active, group.id, load, instance]);

  useEffect(() => { liveLoad.current = () => { void load(undefined, true); }; }, [load]);

  useEffect(() => () => {
    uploadAbort.current?.abort();
    const pending = uploadedRef.current;
    uploadedRef.current = [];
    for (const item of pending) void reader.discard(item).catch(() => {});
    reader.accepted();
  }, [reader]);

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    const engine = new GroupRealtime(api, window.location.origin, {
      onMessage: async envelope => {
        if (!alive.current) return false;
        let authenticated = false;
        try { await instance().decryptIncoming(envelope); authenticated = true; }
        catch { /* Load authorized history to present an explicit unreadable state. */ }
        if (loadTimer.current) clearTimeout(loadTimer.current);
        loadTimer.current = setTimeout(() => liveLoad.current?.(), 120);
        return authenticated;
      },
      onKeysChanged: () => { if (alive.current) liveLoad.current?.(); },
      onDeleted: () => { if (alive.current) liveLoad.current?.(); },
      onUpdated: () => { if (alive.current) liveLoad.current?.(); },
      onConnection: connected => {
        if (!alive.current) return;
        setLiveConnected(connected);
        if (connected) liveLoad.current?.();
      },
    }, {
      groupDeviceProof: async csrfToken => signGroupRealtimeProof(await instance().initialize(), csrfToken),
    });
    realtime.current = engine;
    engine.connect(group.id);
    return () => {
      if (loadTimer.current) { clearTimeout(loadTimer.current); loadTimer.current = null; }
      realtime.current = null;
      engine.dispose();
    };
  }, [active, api, group.id, instance]);

  useEffect(() => {
    if (!active) return;
    // Realtime triggers an immediate load after each persisted event; REST polling stays as the
    // bounded fallback and slows down while the socket is healthy.
    const timer = window.setInterval(() => { void load(undefined, true); }, liveConnected ? 15000 : 7000);
    return () => window.clearInterval(timer);
  }, [active, liveConnected, load]);

  const send = async () => {
    const text = draft.trim();
    if ((!text && files.length === 0) || sending) return;
    setSending(true); setError('');
    let sealed = false;
    try {
      const engine = instance();
      await engine.initialize();
      const submit = async (envelope: GroupMessageEnvelope): Promise<PersistenceAck> => {
        const live = realtime.current;
        if (live?.connected) {
          try { return await live.send(envelope); }
          catch (failure) {
            if (failure instanceof SocketFailure && failure.permanent) throw failure;
            // Retryable live failure: the REST path uses the exact same id and bytes.
          }
        }
        const stored = await engine.api.submit(envelope);
        return { conversationId: group.id, messageId: envelope.id, status: 'sent', timestamp: stored.storedAt };
      };
      if (await engine.hasPending(group.id)) {
        setStatus('Retrying pending group message...');
        await engine.retryPending(group.id, submit);
        if (alive.current) { setStatus('Pending message reconciled'); setError(''); setPendingBlocked(false); await load(undefined, true); }
        return;
      }
      let manifests: EncryptedAttachmentManifest[] = [];
      let messageId: string | undefined;
      if (files.length) {
        const controller = new AbortController();
        uploadAbort.current = controller;
        uploadedRef.current = [];
        try {
          for (const [index, file] of files.entries()) {
            if (controller.signal.aborted) throw new Error('Upload cancelled.');
            setStatus(`Encrypting and uploading ${index + 1} of ${files.length}: ${file.name}`);
            setUploadProgress(`${index + 1}/${files.length}`);
            const item = await reader.upload(file, controller.signal);
            uploadedRef.current.push(item);
          }
          const batch = await reader.seal(uploadedRef.current);
          sealed = true;
          uploadedRef.current = [];
          manifests = batch.manifests;
          messageId = batch.messageId;
        } finally {
          uploadAbort.current = null;
          setUploadProgress('');
        }
      }
      setStatus('Encrypting and sending...');
      const content = manifests.length ? encodeAuthenticatedContent({ text, attachments: manifests }) : text;
      await engine.send(group.id, displayName, content, messageId, submit);
      if (!alive.current) return;
      if (messageId) reader.accepted(messageId);
      uploadedRef.current = [];
      setDraft(''); setFiles([]); setStatus('Sent'); setUploadProgress(''); setError('');
      await load(undefined, true);
    } catch (failure) {
      if (!sealed) {
        // Before a sealed batch the uploads are still pending and can be discarded server-side.
        const pending = uploadedRef.current;
        uploadedRef.current = [];
        for (const item of pending) void reader.discard(item).catch(() => {});
        if (pending.length) reader.accepted();
      }
      if (alive.current) {
        const code = failure instanceof E2eeError ? failure.code : null;
        if (code === 'nonce_failed') reader.accepted();
        const cancelled = failure instanceof Error && /cancel(?:l)?ed/i.test(failure.message);
        setError(cancelled ? 'Upload cancelled. Pending files were discarded; the message was not sent.'
          : code === 'stale_epoch' ? 'Group membership or device keys changed. Refresh and try again.'
            : code === 'recipient_missing' ? 'Waiting for every current member to enroll a secure device.'
              : failure instanceof E2eeError ? failure.message : safeApiMessage(failure, 'The group message could not be sent.'));
        setStatus('');
        setUploadProgress('');
        // A still-stored pending envelope means the outcome is uncertain or retryable; expose an
        // explicit discard instead of silently wedging the composer.
        const stuck = await instance().hasPending(group.id).catch(() => false);
        if (alive.current && stuck) setPendingBlocked(true);
      }
    } finally { if (alive.current) setSending(false); }
  };

  const discardPending = async () => {
    try {
      await instance().discardPending(group.id);
      if (!alive.current) return;
      setPendingBlocked(false); setError(''); setStatus('Discarded the unconfirmed pending message.');
    } catch {
      if (alive.current) setError('The pending message could not be discarded.');
    }
  };

  const unsend = async (row: GroupDecryptedRow) => {
    if (row.message.senderId !== currentUserId || row.message.state !== 'active') return;
    if (!window.confirm('Unsend this group message for everyone? Copies already downloaded cannot be recalled.')) return;
    try {
      await instance().remove(group.id, row.message);
      await load();
    } catch (failure) { setError(safeApiMessage(failure, 'The message could not be unsent.')); }
  };

  const attachmentsOf = (row: GroupDecryptedRow, manifests: EncryptedAttachmentManifest[] | undefined): MessageAttachment[] => {
    if (!manifests?.length) return [];
    if (manifests.some(manifest => manifest.conversationId !== group.id || manifest.messageId !== row.message.id ||
      manifest.senderId !== row.message.senderId)) return [];
    return manifests.map(manifest => ({
      id: manifest.id, name: manifest.name, mimeType: manifest.mimeType, sizeBytes: manifest.size,
      type: getAttachmentRule(manifest.name)!.kind, url: '', encrypted: manifest,
    }));
  };
  const shared = rows.flatMap(row => {
    if (!row.text) return [];
    const decoded = decodeAuthenticatedContent(row.text);
    return attachmentsOf(row, decoded?.attachments).map(attachment => ({ row, attachment }));
  });

  return <div className={styles.chat} aria-label={`${group.name} encrypted group chat`}>
    <header className={styles.header}>
      <div><h3>Encrypted group chat</h3><p>{group.memberCount} members · {liveConnected ? 'Live delivery connected' : 'REST fallback'} · epoch keys wrap to every active member device</p></div>
      <Button size="sm" variant="ghost" leadingIcon={<RefreshCw size={14} aria-hidden="true" />} disabled={loading} onClick={() => void load()}>Refresh</Button>
    </header>
    {error && <p role="alert" className={styles.error}>{error}</p>}
    {status && <p role="status" className={styles.status}>{status}</p>}
    <div className={styles.messages} aria-live="polite">
      {loading && rows.length === 0 ? <p className={styles.muted}>Loading encrypted group history...</p>
        : rows.length === 0 ? <p className={styles.muted}>No messages yet. Sending the first message establishes a group key epoch.</p>
          : null}
      {cursor && <Button size="sm" variant="ghost" disabled={loading} onClick={() => void load(cursor)}>Load older messages</Button>}
      {[...rows].reverse().map(row => {
        const decoded = row.text ? decodeAuthenticatedContent(row.text) : { text: '', attachments: undefined };
        const files = decoded ? attachmentsOf(row, decoded.attachments) : [];
        return <article key={row.message.storageId} className={`${styles.message} ${row.message.senderId === currentUserId ? styles.own : ''}`}>
          <header><strong>{row.message.senderName}</strong><time dateTime={row.message.timestamp}>{formatTime(row.message.timestamp)}</time>
            {row.message.senderId === currentUserId && row.message.state === 'active' && <button type="button" className={styles.unsend} aria-label="Unsend message" onClick={() => void unsend(row)}><Trash2 size={13} aria-hidden="true" /></button>}
          </header>
          {row.message.state === 'deleted' ? <p className={styles.muted}>This message was unsent.</p>
            : row.error ? <p className={styles.unreadable}>{row.error}</p> : <>
              {decoded?.text && <p className={styles.body}>{decoded.text}</p>}
              {files.length ? <EncryptedAttachmentContext.Provider value={reader.read}>
                <ul className={styles.files}>{files.map(attachment => <li key={attachment.id}>
                  <AttachmentDownloadLink attachment={attachment} url="#" label={`Download ${attachment.name}`}>
                    <span className={styles.fileName}>{attachment.name}</span>
                  </AttachmentDownloadLink>
                  <span className={styles.muted}>{formatBytes(attachment.sizeBytes)}</span>
                </li>)}</ul>
              </EncryptedAttachmentContext.Provider> : null}
            </>}
        </article>;
      })}
    </div>
    {shared.length > 0 && <details className={styles.shared}><summary>Shared files ({shared.length})</summary>
      <ul className={styles.files}>{shared.map(({ row, attachment }) => <li key={`${row.message.storageId}:${attachment.id}`}>
        <span className={styles.fileName}>{attachment.name}</span><span className={styles.muted}>{row.message.senderName} · {formatBytes(attachment.sizeBytes)}</span>
      </li>)}</ul></details>}
    <div className={styles.composer}>
      {files.length > 0 && <ul className={styles.files} aria-label="Files to send">{files.map((file, index) => <li key={`${file.name}:${file.size}:${index}`}>
        <span className={styles.fileName}>{file.name}</span><span className={styles.muted}>{formatBytes(file.size)}</span>
        <button type="button" className={styles.unsend} aria-label={`Remove ${file.name}`} onClick={() => setFiles(previous => previous.filter((_, i) => i !== index))}><X size={13} aria-hidden="true" /></button>
      </li>)}</ul>}
      <TextArea label="Group message" rows={2} maxLength={4000} value={draft} placeholder="Encrypted to every active member device"
        onChange={event => setDraft(event.target.value)} />
      <input ref={fileInput} type="file" multiple hidden aria-label="Group attachments" onChange={event => { setFiles([...(event.target.files ?? [])]); event.target.value = ''; }} />
      <div className={styles.row}>
        <Button size="sm" variant="outline" leadingIcon={<Paperclip size={14} aria-hidden="true" />} disabled={sending} onClick={() => fileInput.current?.click()}>Attach files</Button>
        <Button leadingIcon={<Send size={15} aria-hidden="true" />} loading={sending} disabled={!draft.trim() && files.length === 0} onClick={() => void send()}>Send encrypted</Button>
        {sending && uploadAbort.current && <Button size="sm" variant="outline" onClick={() => uploadAbort.current?.abort()}>Cancel upload</Button>}
        {!sending && files.length > 0 && error && <Button size="sm" variant="outline" onClick={() => void send()}>Retry send</Button>}
        {!sending && pendingBlocked && <Button size="sm" variant="outline" leadingIcon={<Trash2 size={14} aria-hidden="true" />} onClick={() => void discardPending()}>Discard pending message</Button>}
        {uploadProgress && <span role="status" className={styles.status}>Uploading {uploadProgress}…</span>}
      </div>
    </div>
    <p className={styles.footnote}>Messages use AES-256-GCM with X25519/HPKE key wraps and an Ed25519 sender proof. File names, keys and manifests stay inside the encrypted message. Removed members cannot decrypt future messages or download new files; already downloaded content cannot be revoked. The server never receives the group key or plaintext.</p>
  </div>;
}
