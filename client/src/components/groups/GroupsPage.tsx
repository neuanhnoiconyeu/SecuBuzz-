'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Archive, LogOut, RefreshCw, Search, UserPlus, Users, X } from 'lucide-react';
import { Button, Dialog, TextArea, TextInput } from '@/components/ui';
import { safeApiMessage, type SessionApi } from '@/api/sessionApi';
import { RemoteGroupsService } from '@/groups/remoteGroupsService';
import type {
  GroupFeatureStatus, GroupRole, GroupSearchUser, RemoteGroup, RemoteGroupInvitation, RemoteGroupMember, RemoteOwnInvitation,
} from '@/groups/groupModel';
import type { SecureMessagingSession } from '@/security/e2ee/session';
import { GroupChat } from './GroupChat';
import styles from './GroupsPage.module.css';

const roleLabel: Record<GroupRole, string> = { owner: 'Owner', admin: 'Admin', member: 'Member' };

export function GroupsPage({ api, secure, currentUserId, displayName, active = true, focusGroupId = null }: {
  api: SessionApi; secure: SecureMessagingSession; currentUserId: string; displayName: string; active?: boolean; focusGroupId?: string | null;
}) {
  const service = useMemo(() => new RemoteGroupsService(api), [api]);
  const [feature, setFeature] = useState<GroupFeatureStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [groups, setGroups] = useState<RemoteGroup[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [members, setMembers] = useState<RemoteGroupMember[]>([]);
  const [ownInvites, setOwnInvites] = useState<RemoteOwnInvitation[]>([]);
  const [managerInvites, setManagerInvites] = useState<RemoteGroupInvitation[]>([]);
  const [busy, setBusy] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [inviteQuery, setInviteQuery] = useState('');
  const [inviteResults, setInviteResults] = useState<GroupSearchUser[]>([]);

  const selected = groups.find(group => group.id === selectedId) ?? null;
  const canManage = selected?.role === 'owner' || selected?.role === 'admin';
  const isOwner = selected?.role === 'owner';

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

  const loadDetail = useCallback(async (group: RemoteGroup) => {
    setEditName(group.name); setEditDescription(group.description ?? '');
    try { const page = await service.members(group.id); setMembers(page.items); }
    catch (failure) { setMembers([]); setError(safeApiMessage(failure, 'Group members could not be loaded.')); }
    try { const page = await service.groupInvitations(group.id); setManagerInvites(page.items); }
    catch { setManagerInvites([]); }
  }, [service]);

  useEffect(() => { if (active) void refresh(); }, [active, refresh]);
  useEffect(() => {
    if (!focusGroupId) return;
    setSelectedId(current => groups.some(group => group.id === focusGroupId) ? focusGroupId : current);
  }, [focusGroupId, groups]);
  useEffect(() => {
    if (!selected) return;
    void loadDetail(selected);
  }, [selectedId, groups, loadDetail]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (label: string, action: () => Promise<void>, fallback: string) => {
    setBusy(label); setError('');
    try { await action(); await refresh(); }
    catch (failure) { setError(safeApiMessage(failure, fallback)); }
    finally { setBusy(''); }
  };

  const createGroup = async (event: FormEvent) => {
    event.preventDefault();
    if (!createName.trim()) { setError('Enter a group name.'); return; }
    await run('create', async () => {
      const result = await service.create({ name: createName.trim(), description: createDescription.trim() });
      setCreateOpen(false); setCreateName(''); setCreateDescription('');
      setSelectedId(result.group.id);
    }, 'The group could not be created.');
  };

  const searchUsers = async () => {
    const query = inviteQuery.trim();
    if (query.length < 2) { setInviteResults([]); return; }
    setBusy('search'); setError('');
    try { const page = await service.searchUsers(query); setInviteResults(page.items); }
    catch (failure) { setError(safeApiMessage(failure, 'User search is unavailable.')); }
    finally { setBusy(''); }
  };

  if (loading && !feature) return <div className={styles.page}><p role="status">Loading groups...</p></div>;
  if (!feature?.groupApi) return <div className={styles.page}>
    <header className={styles.header}><div><p className={styles.eyebrow}>TEAM SPACES</p><h1 className="display-heading display-heading--page">Groups</h1></div></header>
    <div className={styles.empty}><Users size={30} aria-hidden="true" /><h2>Group management is currently unavailable</h2>
      <p>Group management is not available on this server right now. Nothing is fabricated locally.</p>
      <Button variant="outline" onClick={() => void refresh()}>Check again</Button></div>
  </div>;

  return <div className={styles.page}>
    <header className={styles.header}>
      <div><p className={styles.eyebrow}>TEAM SPACES</p><h1 className="display-heading display-heading--page">Groups</h1>
        <p className={styles.muted}>Create groups, invite people, and manage membership. {feature.groupMessaging ? 'Encrypted group chat is available for participants with enrolled devices.' : 'Encrypted group chat is currently unavailable on this server.'}</p></div>
      <div className={styles.row}>
        <Button size="sm" variant="outline" leadingIcon={<RefreshCw size={15} aria-hidden="true" />} disabled={Boolean(busy) || loading} onClick={() => void refresh()}>Refresh groups</Button>
        <Button leadingIcon={<UserPlus size={17} aria-hidden="true" />} onClick={() => setCreateOpen(true)}>New group</Button>
      </div>
    </header>

    {error && <p role="alert" className={styles.error}>{error}</p>}

    {ownInvites.length > 0 && <section className={styles.invitations} aria-label="Group invitations">
      <h2>Invitations</h2>
      <ul aria-label="Your group invitations">{ownInvites.map(invitation => <li key={invitation.id}>
        <div><strong>{invitation.groupName}</strong><span className={styles.muted}> invited by {invitation.inviterDisplayName ?? 'a member'}</span></div>
        <div className={styles.row}>
          <Button size="sm" disabled={Boolean(busy)} onClick={() => void run(`accept:${invitation.id}`, async () => { await service.acceptInvitation(invitation.id); }, 'The invitation could not be accepted.')}>Accept</Button>
          <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void run(`decline:${invitation.id}`, async () => { await service.declineInvitation(invitation.id); }, 'The invitation could not be declined.')}>Decline</Button>
        </div>
      </li>)}</ul>
    </section>}

    <div className={styles.layout}>
      <aside className={styles.list} aria-label="Your groups">
        {groups.length === 0 ? <p className={styles.muted}>No groups yet. Create one to get started.</p> :
          groups.map(group => <button key={group.id} type="button" className={`${styles.groupButton} ${group.id === selectedId ? styles.active : ''}`}
            onClick={() => setSelectedId(group.id)} aria-current={group.id === selectedId ? 'true' : undefined}>
            <span className={styles.groupName}>{group.name}</span>
            <span className={styles.muted}>{group.memberCount} member{group.memberCount === 1 ? '' : 's'} - {roleLabel[group.role]}{group.archived ? ' - archived' : ''}</span>
          </button>)}
      </aside>

      <section className={styles.detail} aria-live="polite">
        {!selected ? <div className={styles.empty}><Users size={28} aria-hidden="true" /><h2>Select a group</h2><p>Group details and members appear here.</p></div> : <>
          <div className={styles.detailHeader}>
            <div><h2>{selected.name}</h2><p className={styles.muted}>{selected.description || 'No description.'}</p></div>
            <span className={styles.badge}>{roleLabel[selected.role]}{selected.archived ? ' - archived' : ''}</span>
          </div>

          {feature.groupMessaging && !selected.archived
            ? <GroupChat secure={secure} api={api} group={selected} currentUserId={currentUserId} displayName={displayName} active={active} />
            : <p className={styles.notice}>Encrypted group messaging is disabled on this server. Group management remains available; no plaintext or legacy envelope fallback is used.</p>}

          {isOwner && !selected.archived && <form className={styles.card} onSubmit={event => { event.preventDefault(); void run('rename', async () => { await service.update(selected.id, { name: editName.trim(), description: editDescription.trim() }); }, 'The group could not be updated.'); }}>
            <h3>Group settings</h3>
            <TextInput label="Group name" value={editName} maxLength={80} onChange={event => setEditName(event.target.value)} />
            <TextArea label="Description" value={editDescription} maxLength={500} rows={2} onChange={event => setEditDescription(event.target.value)} />
            <div className={styles.row}><Button type="submit" size="sm" disabled={Boolean(busy) || !editName.trim()}>Save changes</Button>
              {!selected.archived && <Button type="button" size="sm" variant="outline" leadingIcon={<Archive size={15} aria-hidden="true" />} disabled={Boolean(busy)} onClick={() => void run('archive', async () => { await service.archive(selected.id); }, 'The group could not be archived.')}>Archive</Button>}</div>
          </form>}

          {canManage && !selected.archived && <div className={styles.card}>
            <h3>Invite a member</h3>
            <div className={styles.row}>
              <TextInput label="Find a user" type="search" value={inviteQuery} placeholder="Username prefix" onChange={event => setInviteQuery(event.target.value)} />
              <Button type="button" size="sm" variant="outline" leadingIcon={<Search size={15} aria-hidden="true" />} disabled={Boolean(busy) || inviteQuery.trim().length < 2} onClick={() => void searchUsers()}>Search</Button>
            </div>
            {inviteResults.length > 0 && <ul className={styles.memberList} aria-label="User search results">{inviteResults.map(user => <li key={user.id}>
              <div><strong>{user.displayName ?? user.username}</strong><span className={styles.muted}> @{user.username}</span></div>
              <Button size="sm" disabled={Boolean(busy)} onClick={() => void run(`invite:${user.id}`, async () => { await service.invite(selected.id, user.id); setInviteQuery(''); setInviteResults([]); }, 'The invitation could not be created.')}>Invite</Button>
            </li>)}</ul>}
            {managerInvites.length > 0 && <><h4>Pending invitations</h4><ul className={styles.memberList} aria-label="Pending invitations">{managerInvites.map(invitation => <li key={invitation.id}>
              <div><strong>{invitation.invitee.displayName ?? invitation.invitee.username ?? 'Invitee'}</strong><span className={styles.muted}> - {invitation.state}</span></div>
              <Button size="sm" variant="outline" disabled={Boolean(busy)} onClick={() => void run(`cancel:${invitation.id}`, async () => { await service.cancelInvitation(selected.id, invitation.id); }, 'The invitation could not be cancelled.')}>Cancel</Button>
            </li>)}</ul></>}
          </div>}

          <div className={styles.card}>
            <h3>Members ({members.length})</h3>
            <ul className={styles.memberList} aria-label="Group members">{members.map(member => <li key={member.id}>
              <div><strong>{member.displayName ?? member.username}</strong><span className={styles.muted}> @{member.username} - {roleLabel[member.role]}</span></div>
              {canManage && !selected.archived && member.role !== 'owner' && member.id !== currentUserId && <Button size="sm" variant="outline" leadingIcon={<X size={14} aria-hidden="true" />} disabled={Boolean(busy)} onClick={() => void run(`remove:${member.id}`, async () => { await service.removeMember(selected.id, member.id); }, 'The member could not be removed.')}>Remove</Button>}
            </li>)}</ul>
            {selected.role !== 'owner' && !selected.archived && <Button size="sm" variant="outline" leadingIcon={<LogOut size={15} aria-hidden="true" />} disabled={Boolean(busy)} onClick={() => void run('leave', async () => { await service.leave(selected.id); }, 'The group could not be left.')}>Leave group</Button>}
          </div>

          <p className={styles.notice}>Group messages use per-epoch AES-256-GCM keys wrapped with X25519/HPKE to every active member device and signed with Ed25519. Membership and device changes rotate the epoch. No group key or plaintext reaches the server.</p>
        </>}
      </section>
    </div>

    <Dialog open={createOpen} onOpenChange={setCreateOpen} title="Create a group" description="Members are added by invitation. Group chat availability follows the current server configuration.">
      <form className={styles.form} onSubmit={createGroup}>
        <TextInput label="Group name" value={createName} maxLength={80} required onChange={event => setCreateName(event.target.value)} />
        <TextArea label="Description" value={createDescription} maxLength={500} rows={3} onChange={event => setCreateDescription(event.target.value)} />
        <div className={styles.row}><Button type="submit" loading={busy === 'create'} disabled={Boolean(busy) || !createName.trim()}>Create group</Button><Button type="button" variant="outline" disabled={Boolean(busy)} onClick={() => setCreateOpen(false)}>Cancel</Button></div>
      </form>
    </Dialog>
  </div>;
}
