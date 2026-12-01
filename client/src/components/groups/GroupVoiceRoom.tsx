'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '@/auth/AuthProvider';
import type { AuthUser } from '@/auth/authModel';
import type { SessionApi } from '@/api/sessionApi';
import type { RemoteGroup } from '@/groups/groupModel';
import { Dialog, Button } from '@/components/ui';
import { VoiceRoomAudio } from '@/components/voice/VoiceMedia';
import { VoiceMiniPanel } from '@/components/voice/VoiceMiniPanel';
import { VoiceRoomPanel } from '@/components/voice/VoiceRoomPanel';
import { VoiceRoomsSidebar } from '@/components/voice/VoiceRoomsSidebar';
import { useLiveKitConnection } from '@/voice/useLiveKitConnection';
import { useLiveVoiceRoom } from '@/voice/useLiveVoiceRoom';
import { useRoomPresence } from '@/voice/useRoomPresence';
import { roomFailure, useRoomCatalog } from '@/voice/useRoomCatalog';
import { useVoiceRoomChat } from '@/voice/useVoiceRoomChat';
import type { VoiceRealtimeBus } from '@/voice/voiceChatTypes';
import type { VoiceRoom } from '@/voice/voiceRooms';
import styles from './GroupVoiceRoom.module.css';

export function groupVoiceRoomsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_LIVEKIT_ENABLED === 'true' && process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED === 'true';
}

interface GroupVoiceRoomProps {
  api: SessionApi;
  group: RemoteGroup;
  open: boolean;
  onOpenChange(open: boolean): void;
  onMediaBusy(busy: boolean): void;
  dock: HTMLElement | null;
  joinRestriction?: string | undefined;
  realtimeBus?: VoiceRealtimeBus | undefined;
}

/** Mounted by the authenticated workspace independently of the visible section and group. */
export function GroupVoiceRoom(props: GroupVoiceRoomProps) {
  const { user } = useAuth();
  if (!user) return null;
  return <GroupVoiceRoomSession {...props} user={user} />;
}

function GroupVoiceRoomSession({ api, group, open, onOpenChange, onMediaBusy, dock, joinRestriction, realtimeBus, user }: GroupVoiceRoomProps & { user: AuthUser }) {
  const [joined, setJoined] = useState<{ group: RemoteGroup; room: VoiceRoom } | null>(null);
  const [displayActive, setDisplayActive] = useState(false);
  const [selection, setSelection] = useState<{ groupId: string; roomId: string } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [edit, setEdit] = useState<'create' | 'rename' | 'delete' | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const request = useRef<{ scope: string; name: string; id: string } | null>(null);
  const displayedGroup = displayActive && joined ? joined.group : group;
  const catalog = useRoomCatalog(open ? api : null, displayedGroup.id);
  const { service } = useLiveKitConnection('voice-room', undefined, api);
  const room = selection?.groupId === displayedGroup.id
    ? catalog.rooms.find(candidate => candidate.id === selection.roomId) ?? null
    : null;
  const activeRoom = joined && (catalog.rooms.find(candidate => candidate.id === joined.room.id) ?? joined.room);
  const rooms = useMemo(() => {
    const available = catalog.rooms;
    return activeRoom && !available.some(candidate => candidate.id === activeRoom.id) ? [...available, activeRoom] : available;
  }, [catalog.rooms, activeRoom]);
  const voice = useLiveVoiceRoom(service, user, rooms);
  const mediaBusy = Boolean(voice.targetRoomId && ['requesting-token', 'connecting', 'connected', 'reconnecting', 'leaving'].includes(voice.status));
  const presence = useRoomPresence({ api, rooms, joinedRoomId: voice.joinedRoomId, voiceStatus: voice.status, active: open });
  const chat = useVoiceRoomChat({ api, selectedRoomId: room?.id ?? '', joinedRoomId: voice.joinedRoomId,
    workspaceOpen: open, chatOpen, realtimeBus });
  const differentActiveRoom = mediaBusy && voice.targetRoomId !== room?.id;
  const restriction = differentActiveRoom ? 'Leave your active Voice Room to join this room.' : joinRestriction;
  const leaveRoom = voice.leave;
  const refreshCatalog = catalog.refresh;

  useEffect(() => { onMediaBusy(mediaBusy); }, [mediaBusy, onMediaBusy]);
  useEffect(() => () => onMediaBusy(false), [onMediaBusy]);
  useEffect(() => { setDisplayActive(false); }, [group.id]);
  useEffect(() => {
    if (!open) { setDisplayActive(false); setEdit(null); setChatOpen(false); }
  }, [open]);
  useEffect(() => {
    if (!realtimeBus) return;
    return realtimeBus.subscribe(event => {
      if (event.type !== 'room-deleted' && event.type !== 'room-catalog-changed' && event.type !== 'reconnected') return;
      if (event.type === 'room-deleted' && joined?.room.id === event.roomId) void leaveRoom();
      if (open) void refreshCatalog();
    });
  }, [refreshCatalog, joined?.room.id, leaveRoom, open, realtimeBus]);

  const openActiveRoom = () => {
    if (!joined) return;
    setSelection({ groupId: joined.group.id, roomId: joined.room.id });
    setDisplayActive(true);
    onOpenChange(true);
  };
  const select = (roomId: string) => {
    setSelection({ groupId: displayedGroup.id, roomId });
    setChatOpen(false);
    setError('');
  };
  const join = async (roomId: string) => {
    if (restriction || room?.id !== roomId) return;
    setJoined({ group: displayedGroup, room });
    onMediaBusy(true);
    try { await voice.join(roomId); }
    finally {
      const state = service?.getSnapshot();
      if (!state?.roomId || !['requesting-token', 'connecting', 'connected', 'reconnecting'].includes(state.status)) onMediaBusy(false);
    }
  };
  const startEdit = (mode: 'create' | 'rename' | 'delete') => {
    setEdit(mode);
    setName(mode === 'create' ? '' : room?.name ?? '');
    setError('');
  };
  const saveRoom = async () => {
    if (!edit || inFlight.current || (edit !== 'create' && !room?.canManage)) return;
    inFlight.current = true;
    setSaving(true);
    setError('');
    try {
      if (edit === 'create') {
        const scope = displayedGroup.id;
        if (request.current?.name !== name || request.current?.scope !== scope) request.current = { scope, name, id: crypto.randomUUID() };
        const result = await api.request('/api/voice/rooms?groupId=' + encodeURIComponent(scope), {
          method: 'POST', body: { name, requestId: request.current.id }, status: [200, 201],
        }) as { room: VoiceRoom };
        if (result.room.groupId === scope) select(result.room.id);
      } else if (room) {
        const path = '/api/voice/rooms/' + encodeURIComponent(room.id);
        if (edit === 'rename') await api.request(path, { method: 'PATCH', body: { name } });
        else {
          await api.request(path, { method: 'DELETE', status: 204 });
          if (voice.targetRoomId === room.id) await voice.leave();
          setSelection(null);
        }
      }
      request.current = null;
      setEdit(null);
    } catch (failure) {
      setError(roomFailure(failure));
    } finally {
      setSaving(false);
      inFlight.current = false;
      void catalog.refresh();
    }
  };

  return <>
    {open && <Dialog open title="Voice Rooms" description={displayedGroup.name} closeLabel="Close Voice Rooms"
      className={styles.dialog} onOpenChange={onOpenChange}>
      <section className={styles.presentation} aria-label={displayedGroup.name + ' voice rooms'}>
        <VoiceRoomsSidebar selectedRoomId={room?.id ?? ''} joinedRoomId={voice.joinedRoomId} live={voice}
          rooms={catalog.rooms} presence={presence.snapshot} onCreate={() => startEdit('create')}
          onSelect={select} onLeave={() => void voice.leave()} />
        <div className={styles.roomDetail}>
          {catalog.error && <p role="status">{catalog.error}</p>}
          {!catalog.loaded && !catalog.error && <p role="status">Loading rooms…</p>}
          {catalog.loaded && !catalog.rooms.length && <p>There are no voice rooms in this group yet.</p>}
          {differentActiveRoom && <div className={styles.returnRow}><p>{restriction}</p>
            <Button size="sm" variant="outline" onClick={openActiveRoom}>Open active room</Button></div>}
          {room && <>
            {joinRestriction && !differentActiveRoom && !voice.joinedRoomId && <p role="status">{joinRestriction}</p>}
            <VoiceRoomPanel room={room} controller={{ ...voice, canJoin: voice.canJoin && !restriction, join }}
              user={user} ownerName={room.ownerName ?? undefined} onBack={() => setSelection(null)} presence={presence.snapshot}
              onRenameRoom={room.canManage ? () => startEdit('rename') : undefined}
              onDeleteRoom={room.canManage ? () => startEdit('delete') : undefined}
              chatEnabled chat={chat} chatOpen={chatOpen} onToggleChat={() => setChatOpen(value => !value)}
              onCloseChat={() => setChatOpen(false)} />
          </>}
        </div>
      </section>
      {edit && <Dialog open dismissible={!saving} onOpenChange={value => { if (!value) setEdit(null); }}
        title={edit === 'delete' ? 'Delete voice room' : edit === 'rename' ? 'Rename voice room' : 'Create voice room'}
        description={edit === 'delete' ? 'Everyone in this room will be disconnected.' : 'This room is available to active group members.'}>
        <form onSubmit={event => { event.preventDefault(); void saveRoom(); }}>
          {edit !== 'delete' && <label>Room name<input className="ui-input" value={name} maxLength={64} required
            disabled={saving} onChange={event => setName(event.target.value)} /></label>}
          {error && <p role="alert">{error}</p>}
          <div className="voice-room-dialog-actions">
            <Button type="button" variant="ghost" disabled={saving} onClick={() => setEdit(null)}>Cancel</Button>
            <Button type="submit" loading={saving} variant={edit === 'delete' ? 'danger' : 'primary'}
              disabled={saving || (edit !== 'delete' && !name.trim())}>
              {edit === 'delete' ? 'Delete room' : edit === 'rename' ? 'Save name' : 'Create room'}
            </Button>
          </div>
        </form>
      </Dialog>}
    </Dialog>}
    {!open && activeRoom && dock && createPortal(<VoiceMiniPanel voice={voice} room={activeRoom} groupName={joined?.group.name}
      onReturnToRoom={openActiveRoom} />, dock)}
    <VoiceRoomAudio controller={voice} />
  </>;
}
