'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Archive, ChevronLeft, Headphones, Info, LogOut, RefreshCw, Search, UserPlus, Users, X } from 'lucide-react';
import { Avatar, Button, Dialog, TextArea, TextInput } from '@/components/ui';
import { safeApiMessage, type SessionApi } from '@/api/sessionApi';
import { RemoteGroupsService } from '@/groups/remoteGroupsService';
import type {
  GroupFeatureStatus, GroupRole, GroupSearchUser, RemoteGroup, RemoteGroupInvitation, RemoteGroupMember, RemoteOwnInvitation,
} from '@/groups/groupModel';
import type { SecureMessagingSession } from '@/security/e2ee/session';
import type { EncryptedReplyReference } from '@/messaging/authenticatedContent';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { PROFILE_AVATARS, type ProfileAvatarId } from '@/profiles/profileModel';
import { GroupChat } from './GroupChat';
import { ConversationNicknameForm, ConversationThemeOptions } from '@/components/messenger/ConversationHeader';
import { useGroupPreferences } from '@/groups/useGroupPreferences';
import { groupVoiceRoomsEnabled } from './GroupVoiceRoom';
import { GroupMessagingSession } from '@/groups/groupSession';
import { useBackgroundGroupActivity, type GroupActivity } from '@/groups/useBackgroundGroupActivity';
import styles from './GroupsPage.module.css';

const roleLabel: Record<GroupRole, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };
type GroupDialog = 'name' | 'description' | 'invite' | { label: string; description?: string; action: () => Promise<unknown>; fallback: string };
const memberAvatar = (avatar: string | null): ProfileAvatarId =>
  PROFILE_AVATARS.find(preset => preset.id === avatar)?.id ?? 'initials';

export function GroupsPage({ api, secure, currentUserId, displayName, active = true, focusGroupId = null, onOpenVoiceRooms, onOpenFiles, onActivity }: {
  api: SessionApi; secure: SecureMessagingSession; currentUserId: string; displayName: string; active?: boolean; focusGroupId?: string | null;
  onOpenVoiceRooms?: (group: RemoteGroup) => void;
  onOpenFiles?: () => void;
  onActivity?: (event: GroupActivity) => void;
}) {
  const service = useMemo(() => new RemoteGroupsService(api), [api]);
  const groupSession = useMemo(() => new GroupMessagingSession(secure, api), [api, secure]);
  const [feature, setFeature] = useState<GroupFeatureStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [groups, setGroups] = useState<RemoteGroup[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{ id: string; members: RemoteGroupMember[]; invitations: RemoteGroupInvitation[] } | null>(null);
  const [ownInvites, setOwnInvites] = useState<RemoteOwnInvitation[]>([]);
  const [busy, setBusy] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [query, setQuery] = useState('');
  const [infoOpen, setInfoOpen] = useState(false);
  const [dialog, setDialog] = useState<GroupDialog | null>(null);
  const [customization, setCustomization] = useState<'theme' | 'nicknames' | null>(null);
  const [nicknameTarget, setNicknameTarget] = useState('');
  const [editValue, setEditValue] = useState('');
  const [inviteQuery, setInviteQuery] = useState('');
  const [inviteResults, setInviteResults] = useState<GroupSearchUser[]>([]);
  const [inviteSearched, setInviteSearched] = useState(false);
  const [sharedFilesTarget, setSharedFilesTarget] = useState<HTMLDivElement | null>(null);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [replies, setReplies] = useState<Record<string, EncryptedReplyReference | null>>({});
  const mobileBackRef = useRef<HTMLButtonElement | null>(null);
  const selectedGroupRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileDetailOpen = useRef(false);
  const infoTrigger = useRef<HTMLButtonElement>(null);
  const infoClose = useRef<HTMLButtonElement>(null);
  const wasInfoOpen = useRef(false);
  const appliedGroupFocus = useRef<string | null>(null);

  const selected = groups.find(group => group.id === selectedId) ?? null;
  const displayedGroups = groups.filter(group => group.name.toLowerCase().includes(query.trim().toLowerCase()));
  const mobileView = selected && mobileDetailOpen ? 'detail' : 'list';
  const canManage = selected?.role === 'owner' || selected?.role === 'admin';
  const isOwner = selected?.role === 'owner';
  const currentDetail = detail?.id === selectedId ? detail : null;
  const members = currentDetail?.members ?? [];
  const managerInvites = currentDetail?.invitations.filter(invitation => invitation.state === 'pending') ?? [];
  const chatAvailable = feature?.groupMessaging && selected && !selected.archived;
  const preferences = useGroupPreferences(api, active ? selected?.id ?? null : null);
  const updateUnread = useCallback(async () => {
    try {
      const result = await service.list();
      const current = new Map(result.items.map(group => [group.id, group]));
      setGroups(previous => previous.flatMap(group => {
        const fresh = current.get(group.id);
        if (!fresh) return [];
        return fresh.unreadCount === group.unreadCount && fresh.archived === group.archived ? [group] : [fresh];
      }));
    } catch { /* The visible catalog can reconcile on navigation. */ }
  }, [service]);
  const activity = useBackgroundGroupActivity(api, groupSession, groups, active ? selectedId : null,
    feature?.groupMessaging === true, event => {
      if (event.kind === 'message') void updateUnread();
      onActivity?.(event);
    });
  const nicknameMember = members.find(member => member.id === nicknameTarget) ?? members[0];
  const nickname = nicknameMember ? preferences.preferences?.nicknames[nicknameMember.id] : undefined;

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const status = await service.featureStatus();
      setFeature(status);
      if (!status.groupApi) { setGroups([]); setOwnInvites([]); return; }
      const [list, invitations] = await Promise.all([service.list(), service.ownInvitations()]);
      setGroups(list.items); setOwnInvites(invitations.items);
      setSelectedId(current => current && list.items.some(group => group.id === current) ? current : list.items[0]?.id ?? null);
    } catch (failure) {
      setError(safeApiMessage(failure, 'Groups are unavailable right now.'));
    } finally { setLoading(false); }
  }, [service]);

  useEffect(() => { if (active || onActivity) void refresh(); }, [active, onActivity, refresh]);
  useEffect(() => () => groupSession.dispose(), [groupSession]);
  useEffect(() => {
    if (!focusGroupId) { appliedGroupFocus.current = null; return; }
    if (appliedGroupFocus.current === focusGroupId || !groups.some(group => group.id === focusGroupId)) return;
    appliedGroupFocus.current = focusGroupId;
    setSelectedId(focusGroupId);
    setMobileDetailOpen(true);
  }, [focusGroupId, groups]);
  useEffect(() => {
    if (!active || !selected) return;
    let cancelled = false;
    setDetailError('');
    const id = selected.id;
    void Promise.allSettled([
      service.members(id),
      canManage && !selected.archived ? service.groupInvitations(id) : Promise.resolve({ items: [] }),
    ]).then(([roster, invitations]) => {
      if (cancelled) return;
      setDetail({ id, members: roster.status === 'fulfilled' ? roster.value.items : [],
        invitations: invitations.status === 'fulfilled' ? invitations.value.items : [] });
      if (roster.status === 'rejected') setDetailError(safeApiMessage(roster.reason, 'Group members could not be loaded.'));
      else if (invitations.status === 'rejected') setDetailError(safeApiMessage(invitations.reason, 'Pending invitations could not be loaded.'));
    });
    return () => { cancelled = true; };
  }, [active, canManage, selected, service]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function' || !window.matchMedia('(max-width: 760px)').matches) return;
    if (mobileView === 'detail') mobileBackRef.current?.focus();
    else if (wasMobileDetailOpen.current) selectedGroupRef.current?.focus();
    wasMobileDetailOpen.current = mobileView === 'detail';
  }, [mobileView, selectedId]);

  const closeInfo = useCallback(() => {
    setInfoOpen(false);
  }, []);
  useEffect(() => {
    if (infoOpen) infoClose.current?.focus();
    else if (wasInfoOpen.current) infoTrigger.current?.focus();
    wasInfoOpen.current = infoOpen;
  }, [infoOpen, selectedId]);
  const changeDraft = useCallback((value: string) => {
    if (selectedId) setDrafts(current => ({ ...current, [selectedId]: value }));
  }, [selectedId]);
  const restoreDraft = useCallback((value: string) => {
    if (selectedId) setDrafts(current => current[selectedId] ? current : { ...current, [selectedId]: value });
  }, [selectedId]);
  const changeReply = useCallback((reference: EncryptedReplyReference | null) => {
    if (selectedId) setReplies(current => ({ ...current, [selectedId]: reference }));
  }, [selectedId]);
  const markGroupRead = useCallback(() => {
    setGroups(current => current.some(group => group.id === selectedId && group.unreadCount)
      ? current.map(group => group.id === selectedId ? { ...group, unreadCount: 0 } : group) : current);
  }, [selectedId]);

  const run = async (label: string, action: () => Promise<unknown>, fallback: string) => {
    setBusy(label); setError('');
    try { await action(); await refresh(); return true; }
    catch (failure) { setError(safeApiMessage(failure, fallback)); return false; }
    finally { setBusy(''); }
  };

  const createGroup = async (event: FormEvent) => {
    event.preventDefault();
    if (!createName.trim()) return;
    await run('create', async () => {
      const result = await service.create({ name: createName.trim(), description: createDescription.trim() });
      setCreateOpen(false); setCreateName(''); setCreateDescription('');
      setSelectedId(result.group.id);
      setMobileDetailOpen(true);
    }, 'The group could not be created.');
  };

  const searchUsers = async (event: FormEvent) => {
    event.preventDefault();
    const prefix = inviteQuery.trim();
    if (prefix.length < 2) return;
    setBusy('search'); setError(''); setInviteResults([]); setInviteSearched(false);
    try { const page = await service.searchUsers(prefix); setInviteResults(page.items); setInviteSearched(true); }
    catch (failure) { setError(safeApiMessage(failure, 'User search is unavailable.')); }
    finally { setBusy(''); }
  };

  const back = () => { setMobileDetailOpen(false); setInfoOpen(false); };
  const panelActions = selected && <>
    {!selected.archived && onOpenVoiceRooms && groupVoiceRoomsEnabled() && <Button size="sm" variant="ghost" className={styles.toolbarButton}
      title="Voice Rooms" aria-label="Voice Rooms" onClick={() => onOpenVoiceRooms(selected)}><Headphones size={20} aria-hidden="true" /></Button>}
    <Button ref={infoTrigger} size="sm" variant="ghost" className={styles.toolbarButton} title="Group Info" aria-label="Group Info"
      aria-expanded={infoOpen} aria-controls={infoOpen ? 'group-info' : undefined}
      onClick={() => infoOpen ? closeInfo() : setInfoOpen(true)}><Info size={20} aria-hidden="true" /></Button>
  </>;

  return <div className={styles.layout} data-mobile-view={mobileView} data-info-open={infoOpen}>
    <aside className={styles.list} aria-label="Your groups">
      <header className={styles.listHeader}>
        <h1 id="groups-page-title" className="display-heading display-heading--panel">Groups</h1>
        <div className={styles.row}>
          <Button size="sm" variant="ghost" aria-label="Refresh groups" title="Refresh groups" disabled={Boolean(busy) || loading}
            onClick={() => void refresh()}><RefreshCw size={17} aria-hidden="true" /></Button>
          {feature?.groupApi && <Button size="sm" leadingIcon={<UserPlus size={16} aria-hidden="true" />} onClick={() => { setError(''); setCreateOpen(true); }}>New group</Button>}
        </div>
      </header>
      {feature?.groupApi && <TextInput label="Search groups" type="search" value={query} onChange={event => setQuery(event.target.value)} />}
      <div className={styles.groupScroll}>
        {error && !dialog && !createOpen && <p role="alert" className={styles.error}>{error}</p>}
        {loading && <p className={styles.muted} role="status">Loading groups…</p>}
        {!loading && !feature?.groupApi && <p className={styles.muted}>Group management is currently unavailable.</p>}
        {ownInvites.length > 0 && <details className={styles.category} open>
          <summary>Invitations ({ownInvites.length})</summary>
          <ul className={styles.memberList} aria-label="Your group invitations">{ownInvites.map(invitation => <li key={invitation.id}>
            <div><strong>{invitation.groupName}</strong><small>Invited by {invitation.inviterDisplayName ?? 'a member'}</small></div>
            <div className={styles.row}>
              <Button size="sm" disabled={Boolean(busy)} onClick={() => void run('accept', () => service.acceptInvitation(invitation.id), 'The invitation could not be accepted.')}>Accept</Button>
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void run('decline', () => service.declineInvitation(invitation.id), 'The invitation could not be declined.')}>Decline</Button>
            </div>
          </li>)}</ul>
        </details>}
        {!loading && feature?.groupApi && displayedGroups.length === 0 && <p className={styles.muted}>{groups.length ? 'No matching groups.' : 'No groups yet. Create one to get started.'}</p>}
        {displayedGroups.map(group => <button key={group.id} type="button" className={styles.groupButton}
          ref={group.id === selectedId ? selectedGroupRef : undefined}
          onClick={() => {
            if (selectedId !== group.id) { setInfoOpen(false); setDialog(null); setCustomization(null); setNicknameTarget(''); setError(''); }
            setSelectedId(group.id); setMobileDetailOpen(true);
          }} aria-current={group.id === selectedId ? 'true' : undefined}>
          <span aria-hidden="true"><Avatar name={group.name} /></span>
          <span className={styles.identity}><strong>{group.name}</strong>
            <small>{!group.archived && Object.keys(activity[group.id] ?? {}).length > 0 && group.id !== selectedId
              ? `${Object.values(activity[group.id] ?? {}).join(', ')} typing…`
              : `${group.memberCount} ${group.memberCount === 1 ? 'member' : 'members'} · ${roleLabel[group.role]}${group.archived ? ' · Archived' : ''}`}</small></span>
          {Boolean(group.unreadCount) && <span className={styles.unread} aria-label={`${group.unreadCount} unread messages`}>{group.unreadCount}</span>}
        </button>)}
      </div>
    </aside>

    <section className={styles.detail} aria-label="Group conversation">
      {!selected ? <div className={styles.empty}><Users size={28} aria-hidden="true" /><h2>Select a group</h2></div>
        : chatAvailable ? <GroupChat key={selected.id} secure={secure} groupSession={groupSession} api={api} group={selected} currentUserId={currentUserId}
          displayName={displayName} active={active} actions={panelActions} onBack={back} backButtonRef={mobileBackRef}
          draft={drafts[selected.id] ?? ''} onDraftChange={changeDraft} onRestoreDraft={restoreDraft}
          reply={replies[selected.id] ?? null} onReplyChange={changeReply} onRead={markGroupRead}
          members={members} groups={groups} themeId={preferences.themeId} nicknames={preferences.preferences?.nicknames}
          onPreferencesChanged={preferences.refresh}
          sharedFilesTarget={infoOpen ? sharedFilesTarget : null} />
        : <>
          <header className={styles.detailHeader}>
            <button type="button" className={styles.mobileBack} ref={mobileBackRef} onClick={back} aria-label="Back to groups"><ChevronLeft size={21} aria-hidden="true" /></button>
            <Avatar name={selected.name} /><h2>{selected.name}</h2>{panelActions}
          </header>
          <p className={styles.muted}>{selected.archived ? 'This group is archived. Encrypted group chat is unavailable.'
            : 'Encrypted group messaging is disabled on this server.'}</p>
        </>}
    </section>

    {selected && infoOpen && <aside className={styles.info} id="group-info" aria-labelledby="group-info-title"
      onKeyDown={event => { if (event.key === 'Escape' && !dialog) { event.stopPropagation(); closeInfo(); } }}>
      <header className={styles.infoHeader}>
        <h2 id="group-info-title">Group Info</h2>
        <Button size="sm" variant="ghost" ref={infoClose} onClick={closeInfo} aria-label="Close Group Info"><X size={19} aria-hidden="true" /></Button>
      </header>
      <div className={styles.infoIdentity}>
        <Avatar name={selected.name} size="lg" /><strong>{selected.name}</strong>
        <small>{selected.memberCount} {selected.memberCount === 1 ? 'member' : 'members'}</small>
        {selected.description && <p>{selected.description}</p>}
      </div>
      {error && !dialog && <p role="alert" className={styles.error}>{error}</p>}
      <details className={styles.category}>
        <summary>Customize Chat</summary>
        {isOwner && !selected.archived && <>
          <Button variant="ghost" className={styles.action} onClick={() => { setError(''); setEditValue(selected.name); setDialog('name'); }}>Change group name</Button>
          <Button variant="ghost" className={styles.action} onClick={() => { setError(''); setEditValue(selected.description ?? ''); setDialog('description'); }}>Edit group description</Button>
        </>}
        {!selected.archived && <>
          <Button variant="ghost" className={styles.action} onClick={() => { setCustomization('theme'); void preferences.refresh(); }}>Change theme</Button>
          <Button variant="ghost" className={styles.action} onClick={() => { setCustomization('nicknames'); void preferences.refresh(); }}>Edit nicknames</Button>
        </>}
      </details>
      <details className={styles.category}>
        <summary>Group Members</summary>
        {canManage && !selected.archived && <Button variant="ghost" className={styles.action} leadingIcon={<UserPlus size={16} aria-hidden="true" />}
          onClick={() => { setError(''); setInviteQuery(''); setInviteResults([]); setInviteSearched(false); setDialog('invite'); }}>Invite a member</Button>}
        {!currentDetail && <p className={styles.muted} role="status">Loading members…</p>}
        {detailError && <p className={styles.error} role="alert">{detailError}</p>}
        <ul className={styles.memberList} aria-label="Group members">{members.map(member => <li key={member.id}>
          <ProfileAvatar displayName={member.displayName ?? member.username} avatar={memberAvatar(member.avatar)} size="sm" />
          <span className={styles.identity}><strong>{member.displayName ?? member.username}</strong><small>@{member.username} · {roleLabel[member.role]}</small></span>
          {isOwner && !selected.archived && member.role !== 'owner' && <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => {
            const role = member.role === 'admin' ? 'member' : 'admin';
            setError('');
            setDialog({
              label: role === 'admin' ? 'Make admin' : 'Remove admin role',
              description: (member.displayName ?? member.username) + ' will become a group ' + role + '.',
              action: () => service.changeRole(selected.id, member.id, role, selected.membershipRevision),
              fallback: 'The member role could not be changed.',
            });
          }}>{member.role === 'admin' ? 'Remove admin role' : 'Make admin'}</Button>}
          {canManage && !selected.archived && member.id !== currentUserId && (member.role === 'member' || (isOwner && member.role === 'admin')) &&
            <Button size="sm" variant="ghost" aria-label={'Remove ' + (member.displayName ?? member.username)} disabled={Boolean(busy)} onClick={() => {
              setError('');
              setDialog({ label: 'Remove ' + (member.displayName ?? member.username), action: () => service.removeMember(selected.id, member.id), fallback: 'The member could not be removed.' });
            }}><X size={16} aria-hidden="true" /></Button>}
        </li>)}</ul>
        {managerInvites.length > 0 && <><h3>Pending invitations</h3><ul className={styles.memberList} aria-label="Pending invitations">{managerInvites.map(invitation => <li key={invitation.id}>
          <span className={styles.identity}>{invitation.invitee.displayName ?? invitation.invitee.username ?? 'Invitee'}</span>
          <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void run('cancel', () => service.cancelInvitation(selected.id, invitation.id), 'The invitation could not be cancelled.')}>Cancel</Button>
        </li>)}</ul></>}
      </details>
      <details className={styles.category}>
        <summary>Shared Media and Files</summary>
        {chatAvailable && <div ref={setSharedFilesTarget} />}
        {onOpenFiles && <Button variant="ghost" className={styles.action} onClick={onOpenFiles}>Open File Center</Button>}
      </details>
      <details className={styles.category}>
        <summary>Privacy and Security</summary>
        <p className={styles.muted}>Your role is {roleLabel[selected.role].toLowerCase()}. {selected.historyPolicy === 'from_joined' ? 'New members can read messages sent after joining.' : 'New members can access group history under the group’s key policy.'}</p>
        {chatAvailable && <p className={styles.muted}>Messages and files are end-to-end encrypted. Membership and device changes rotate the group key.</p>}
        {!selected.archived && <Button variant="ghost" className={styles.action}
          leadingIcon={isOwner ? <Archive size={16} aria-hidden="true" /> : <LogOut size={16} aria-hidden="true" />} disabled={Boolean(busy)} onClick={() => {
            setError('');
            setDialog(isOwner ? { label: 'Archive group', action: () => service.archive(selected.id), fallback: 'The group could not be archived.' }
              : { label: 'Leave group', action: () => service.leave(selected.id), fallback: 'The group could not be left.' });
          }}>{isOwner ? 'Archive group' : 'Leave group'}</Button>}
      </details>
    </aside>}

    {selected && customization && <Dialog open onOpenChange={open => { if (!open) setCustomization(null); }}
      title={customization === 'theme' ? 'Change group theme' : 'Edit group nicknames'}>
      {preferences.error && <p role="alert">{preferences.error}</p>}
      {customization === 'theme' ? <ConversationThemeOptions themeId={preferences.themeId}
        disabled={!preferences.preferences || preferences.saving}
        onChange={themeId => { void preferences.save({ themeId }); }} /> : <>
        <label htmlFor="group-nickname-member">Group member</label>
        <select id="group-nickname-member" className="ui-input" value={nicknameMember?.id ?? ''} disabled={preferences.saving}
          onChange={event => setNicknameTarget(event.target.value)}>
          {members.map(member => <option key={member.id} value={member.id}>{member.displayName ?? member.username}</option>)}
        </select>
        {nicknameMember && preferences.preferences && <ConversationNicknameForm
          key={`${selected.id}:${nicknameMember.id}:${nickname ?? ''}`}
          idPrefix="group-nickname" group customization={{
            viewerId: currentUserId, conversationId: selected.id, themeId: preferences.themeId,
            canEdit: !preferences.preferences.archived, saving: preferences.saving,
            participants: [{ id: nicknameMember.id, username: nicknameMember.username,
              displayName: nicknameMember.displayName ?? nicknameMember.username, ...(nickname ? { nickname } : {}) }],
            onChangeTheme() {},
            onSaveNicknames: nicknames => preferences.save({ nicknames }),
          }} />}
      </>}
    </Dialog>}
    <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Create a group">
      <form className={styles.form} onSubmit={createGroup}>
        {error && createOpen && <p role="alert" className={styles.error}>{error}</p>}
        <TextInput label="Group name" value={createName} maxLength={80} required onChange={event => setCreateName(event.target.value)} />
        <TextArea label="Description" value={createDescription} maxLength={500} rows={3} onChange={event => setCreateDescription(event.target.value)} />
        <Button type="submit" loading={busy === 'create'} disabled={Boolean(busy) || !createName.trim()}>Create group</Button>
      </form>
    </Dialog>

    {selected && dialog && <Dialog open onOpenChange={open => { if (!open) setDialog(null); }} dismissible={!busy}
      title={dialog === 'invite' ? 'Invite a member' : dialog === 'name' ? 'Change group name' : dialog === 'description' ? 'Edit group description' : dialog.label}>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {dialog === 'invite' ? <>
        <form className={styles.row} onSubmit={searchUsers}>
          <TextInput label="Find a user" type="search" value={inviteQuery} placeholder="Username prefix" disabled={Boolean(busy)} onChange={event => {
            setInviteQuery(event.target.value); setInviteResults([]); setInviteSearched(false);
          }} />
          <Button type="submit" size="sm" variant="outline" leadingIcon={<Search size={15} aria-hidden="true" />}
            disabled={Boolean(busy) || inviteQuery.trim().length < 2}>Search</Button>
        </form>
        {inviteSearched && !inviteResults.length && <p role="status">No matching users.</p>}
        {inviteResults.length > 0 && <ul className={styles.memberList} aria-label="User search results">{inviteResults.map(user => <li key={user.id}>
          <div><strong>{user.displayName ?? user.username}</strong><small>@{user.username}</small></div>
          <Button size="sm" disabled={Boolean(busy)} onClick={async () => {
            if (await run('invite', () => service.invite(selected.id, user.id), 'The invitation could not be created.')) setDialog(null);
          }}>Invite</Button>
        </li>)}</ul>}
      </> : typeof dialog === 'string' ? <form className={styles.form} onSubmit={async event => {
        event.preventDefault();
        const patch = dialog === 'name' ? { name: editValue.trim() } : { description: editValue.trim() };
        if (await run('edit', () => service.update(selected.id, patch), 'The group could not be updated.')) setDialog(null);
      }}>
        {dialog === 'name' ? <TextInput label="Group name" required value={editValue} maxLength={80} onChange={event => setEditValue(event.target.value)} />
          : <TextArea label="Description" value={editValue} maxLength={500} rows={3} onChange={event => setEditValue(event.target.value)} />}
        <Button type="submit" loading={busy === 'edit'} disabled={Boolean(busy) || (dialog === 'name' && !editValue.trim())}>Save changes</Button>
      </form> : <div className={styles.form}>
        <p>{dialog.description ?? (dialog.label === 'Archive group' ? 'Archiving closes group messaging for all members.' : 'Access to new group messages and group Voice Rooms will end.')}</p>
        <div className={styles.row}><Button variant="outline" disabled={Boolean(busy)} onClick={() => setDialog(null)}>Cancel</Button>
          <Button loading={busy === 'confirm'} disabled={Boolean(busy)} onClick={async () => {
            if (await run('confirm', dialog.action, dialog.fallback)) setDialog(null);
          }}>{dialog.label}</Button></div>
      </div>}
    </Dialog>}
  </div>;
}
