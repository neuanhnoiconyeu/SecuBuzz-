'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, EyeOff, FolderOpen, RefreshCw } from 'lucide-react';
import { Button, TextInput } from '@/components/ui';
import { safeApiMessage, type SessionApi } from '@/api/sessionApi';
import type { SecureMessagingSession } from '@/security/e2ee/session';
import type { MessageAttachment } from '@/messaging/messageModel';
import { AuthenticatedAttachments } from '@/messaging/authenticatedAttachments';
import { EncryptedAttachmentContext } from '@/messaging/EncryptedAttachmentContext';
import { AttachmentDownloadLink } from '@/components/messenger/AttachmentDownloadLink';
import { SlidingTabs } from '@/components/afterlife/SlidingTabs';
import { conversationName, presentMessages } from '@/components/messenger/authenticatedChatPresentation';
import { GroupMessagingSession } from '@/groups/groupSession';
import { RemoteGroupsService } from '@/groups/remoteGroupsService';
import { decodeAuthenticatedContent } from '@/messaging/authenticatedContent';
import { getAttachmentRule } from '../../../../shared/attachmentPolicy';
import styles from './FileManagementCenter.module.css';

interface FileMetadata {
  id: string; conversationId: string; messageId: string; uploadedBy: string;
  sizeBytes: number; createdAt: string; conversationKind: 'direct' | 'group';
}
interface FileEntry extends FileMetadata { conversationName: string; attachment: MessageAttachment | undefined; }
type SortKey = 'date-desc' | 'date-asc' | 'size-desc' | 'size-asc';
type TabKey = 'all' | 'sent' | 'received';

const formatBytes = (value: number) => value >= 1024 * 1024 ? `${(value / 1024 / 1024).toFixed(1)} MB` : value >= 1024 ? `${Math.round(value / 1024)} KB` : `${value} B`;
const formatDate = (value: string) => { const parsed = Date.parse(value); return Number.isFinite(parsed) ? new Date(parsed).toLocaleString() : value; };

export function FileManagementCenter({ session, api, onOpenConversation, onOpenGroup, active = true }: {
  session: SecureMessagingSession; api: SessionApi; onOpenConversation(conversationId: string): void;
  onOpenGroup?(groupConversationId: string): void; active?: boolean;
}) {
  const actorId = session.api.session.actor.id;
  const storageKey = `secubuzz-file-center-hidden:${actorId}`;
  const readers = useRef(new Map<string, AuthenticatedAttachments>());
  const groupSession = useMemo(() => new GroupMessagingSession(session, api), [api, session]);
  useEffect(() => () => groupSession.dispose(), [groupSession]);
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [conversation, setConversation] = useState('');
  const [type, setType] = useState('');
  const [sort, setSort] = useState<SortKey>('date-desc');
  const [tab, setTab] = useState<TabKey>('all');
  const [hidden, setHidden] = useState<Set<string>>(() => {
    if (typeof window === 'undefined') return new Set();
    try { return new Set(JSON.parse(window.localStorage.getItem(storageKey) ?? '[]') as string[]); } catch { return new Set(); }
  });
  const [showHidden, setShowHidden] = useState(false);

  const readerFor = (conversationId: string) => {
    let reader = readers.current.get(conversationId);
    if (!reader) { reader = new AuthenticatedAttachments(session.api.session, conversationId); readers.current.set(conversationId, reader); }
    return reader;
  };

  const resolve = useCallback(async (items: FileMetadata[]): Promise<FileEntry[]> => {
    const names = new Map<string, string>();
    const manifests = new Map<string, Map<string, MessageAttachment>>();
    try {
      const conversations = await session.api.conversations();
      for (const item of conversations.items) names.set(item.id, conversationName(item, actorId));
    } catch { /* keep neutral conversation labels */ }
    try {
      const groups = await new RemoteGroupsService(api).list();
      for (const item of groups.items) names.set(item.id, item.name);
    } catch { /* group names are optional; metadata remains visible */ }
    const unique = [...new Set(items.map(item => item.conversationId))];
    await Promise.all(unique.map(async conversationId => {
      const map = new Map<string, MessageAttachment>();
      const kind = items.find(item => item.conversationId === conversationId)?.conversationKind;
      try {
        let cursor: string | undefined;
        for (let page = 0; page < 3; page += 1) {
          if (kind === 'group') {
            const history = await groupSession.history(conversationId, cursor);
            for (const row of history.items) {
              const decoded = row.text ? decodeAuthenticatedContent(row.text) : null;
              for (const manifest of decoded?.attachments ?? []) {
                if (manifest.conversationId !== conversationId || manifest.messageId !== row.message.id ||
                  manifest.senderId !== row.message.senderId) continue;
                map.set(manifest.id, { id: manifest.id, name: manifest.name, mimeType: manifest.mimeType,
                  sizeBytes: manifest.size, type: getAttachmentRule(manifest.name)!.kind, url: '', encrypted: manifest });
              }
            }
            if (!history.nextCursor) break;
            cursor = history.nextCursor;
          } else {
            const history = await session.history(conversationId, cursor);
            for (const message of presentMessages(history.items).messages) {
              for (const attachment of message.attachments ?? []) map.set(attachment.id, attachment);
            }
            if (!history.nextCursor) break;
            cursor = history.nextCursor;
          }
        }
      } catch { /* names or keys are unavailable; metadata remains visible */ }
      manifests.set(conversationId, map);
    }));
    return items.map(item => ({
      ...item,
      conversationName: names.get(item.conversationId) ?? 'Conversation',
      attachment: manifests.get(item.conversationId)?.get(item.id),
    }));
  }, [actorId, api, groupSession, session]);

  const load = useCallback(async (cursor?: string, append = false) => {
    if (append) setLoadingMore(true); else setLoading(true);
    setError('');
    try {
      const page = await api.request(`/api/attachments/mine?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`) as { items: FileMetadata[]; nextCursor: string | null };
      const resolved = await resolve(page.items);
      setEntries(previous => append ? [...previous, ...resolved] : resolved);
      setNextCursor(page.nextCursor);
    } catch (failure) {
      setError(safeApiMessage(failure, 'Your files could not be loaded.'));
    } finally { setLoading(false); setLoadingMore(false); }
  }, [api, resolve]);

  useEffect(() => { if (active) void load(); }, [active, load]);

  const hide = (id: string) => {
    setHidden(previous => {
      const next = new Set(previous); next.add(id);
      try { localStorage.setItem(storageKey, JSON.stringify([...next])); } catch { /* local view preference only */ }
      return next;
    });
  };

  const conversationOptions = useMemo(() => [...new Map(entries.map(entry => [entry.conversationId, entry.conversationName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [entries]);
  const typeOptions = useMemo(() => [...new Set(entries.map(entry => entry.attachment?.type).filter((value): value is NonNullable<MessageAttachment['type']> => Boolean(value)))].sort(), [entries]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = entries.filter(entry => {
      if (!showHidden && hidden.has(entry.id)) return false;
      if (tab === 'sent' && entry.uploadedBy !== actorId) return false;
      if (tab === 'received' && entry.uploadedBy === actorId) return false;
      if (conversation && entry.conversationId !== conversation) return false;
      if (type && entry.attachment?.type !== type) return false;
      if (query && !(entry.attachment?.name ?? '').toLowerCase().includes(query)) return false;
      return true;
    });
    return filtered.sort((a, b) => {
      if (sort === 'size-desc') return b.sizeBytes - a.sizeBytes;
      if (sort === 'size-asc') return a.sizeBytes - b.sizeBytes;
      const delta = Date.parse(a.createdAt) - Date.parse(b.createdAt);
      return sort === 'date-asc' ? delta : -delta;
    });
  }, [actorId, conversation, entries, hidden, search, showHidden, sort, tab, type]);

  return <div className={styles.page}>
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>YOUR SHARED CONTENT</p><h1 className="display-heading display-heading--page">File Center</h1>
        <p className={styles.muted}>Browse accessible encrypted files, with names decrypted only in this browser. Search, filters and sorting apply to loaded files; load more to expand the results. The server returns authorization-filtered metadata, never filenames, ciphertext or storage keys.</p></div>
      <div className={styles.row}>
        <Button size="sm" variant="outline" leadingIcon={<RefreshCw size={15} aria-hidden="true" />} disabled={loading} onClick={() => void load()}>Refresh</Button>
        <Button size="sm" variant="outline" leadingIcon={<EyeOff size={15} aria-hidden="true" />} onClick={() => setShowHidden(value => !value)}>{showHidden ? 'Hide hidden' : `Show hidden (${hidden.size})`}</Button>
      </div>
    </header>

    {error && <p role="alert" className={styles.error}>{error}</p>}

    <SlidingTabs<TabKey>
      ariaLabel="File direction"
      value={tab}
      onChange={(next) => setTab(next)}
      className={styles.tabs}
      idPrefix="files-tab"
      items={[
        { value: 'all', label: 'All files' },
        { value: 'received', label: 'Received' },
        { value: 'sent', label: 'Sent by me' },
      ]}
    />

    <div className={styles.controls}>
      <TextInput label="Search files" type="search" placeholder="Decrypted filename" value={search} onChange={event => setSearch(event.target.value)} />
      <label className={styles.selectLabel}>Conversation<select value={conversation} onChange={event => setConversation(event.target.value)}>
        <option value="">All conversations</option>{conversationOptions.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label className={styles.selectLabel}>Type<select value={type} onChange={event => setType(event.target.value)}>
        <option value="">All types</option>{typeOptions.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
      <label className={styles.selectLabel}>Sort<select value={sort} onChange={event => setSort(event.target.value as SortKey)}>
        <option value="date-desc">Newest first</option><option value="date-asc">Oldest first</option>
        <option value="size-desc">Largest first</option><option value="size-asc">Smallest first</option></select></label>
    </div>

    {loading ? <p role="status" className={styles.empty}>Loading your files...</p> : visible.length === 0 ? <div className={styles.empty}>
      <FolderOpen size={28} aria-hidden="true" /><h2>No accessible files</h2>
      <p>{entries.length ? 'No file matches these filters.' : 'Encrypted files you can access in direct and group conversations appear here.'}</p>
    </div> : <ul className={styles.list} aria-label="Accessible files">
      {visible.map(entry => <li key={entry.id} className={styles.item}>
        <div className={styles.fileIdentity}>
          <strong>{entry.attachment?.name ?? 'Encrypted file'}</strong>
          <span className={styles.muted}>{entry.conversationName} - {entry.uploadedBy === actorId ? 'You' : 'Received'} - {formatBytes(entry.sizeBytes)} - {formatDate(entry.createdAt)}</span>
          {!entry.attachment && <span className={styles.notice}>Filename and key are unavailable in this browser. Enroll the original device or open the source conversation.</span>}
        </div>
        <div className={styles.actions}>
          {entry.attachment ? <EncryptedAttachmentContext.Provider value={readerFor(entry.conversationId).read}>
            <AttachmentDownloadLink attachment={entry.attachment} url="#" label={`Download ${entry.attachment.name}`}>
              <span className={styles.action}><Download size={14} aria-hidden="true" />Download</span>
            </AttachmentDownloadLink>
          </EncryptedAttachmentContext.Provider> : <span className={styles.disabled}>Download unavailable</span>}
          <Button size="sm" variant="outline" leadingIcon={<FolderOpen size={14} aria-hidden="true" />}
            onClick={() => entry.conversationKind === 'group' && onOpenGroup ? onOpenGroup(entry.conversationId) : onOpenConversation(entry.conversationId)}>Conversation</Button>
          <Button size="sm" variant="ghost" onClick={() => hide(entry.id)}>Hide here</Button>
        </div>
      </li>)}
    </ul>}

    {nextCursor && <Button size="sm" variant="outline" loading={loadingMore} disabled={loadingMore} onClick={() => void load(nextCursor, true)}>Load more files</Button>}

    <p className={styles.notice}>Hiding a file affects only this browser view. Sent-file deletion for all recipients is not enabled; only unsent draft uploads can be discarded. Group files follow current group membership; removed members lose access to future downloads. Deletion cannot remove copies already downloaded by recipients.</p>
  </div>;
}
