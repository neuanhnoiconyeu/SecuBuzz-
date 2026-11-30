import { useEffect, useRef, useState } from 'react';
import { roomFailure } from '@/voice/useRoomCatalog';
import { usePersistentVoiceSession, type PersistentVoiceSession } from '@/voice/usePersistentVoiceSession';
import type { AuthUser } from '@/auth/authModel';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { AfterlifeScene, Ornament } from '@/components/afterlife/AfterlifeUI';
import { Button, Dialog } from '@/components/ui';
import { ConversationSidebar } from '@/components/messenger/ConversationSidebar';
import { VOICE_ROOMS } from '@/voice/voiceRooms';
import { VoiceRoomPanel } from './VoiceRoomPanel';
import { VoiceRoomsSidebar } from './VoiceRoomsSidebar';
import { VoiceRoomAudio } from './VoiceMedia';

interface VoiceRoomsWorkspaceProps {
  user: AuthUser;
  onClose(): void;
  onLogout(): Promise<boolean>;
  isLoggingOut: boolean;
  logoutError: string | null;
  session?: PersistentVoiceSession;
}

function StandaloneVoiceRoomsWorkspace(props: VoiceRoomsWorkspaceProps) {
  const session = usePersistentVoiceSession(props.user);
  return <VoiceRoomsWorkspaceView {...props} session={session} renderAudio />;
}

/** Real accounts can use voice without fictional chat/friend data or a messenger crypto adapter. */
export function VoiceRoomsWorkspace(props: VoiceRoomsWorkspaceProps) {
  if (props.session) {
    return <VoiceRoomsWorkspaceView {...props} session={props.session} renderAudio={false} />;
  }
  return <StandaloneVoiceRoomsWorkspace {...props} />;
}

function VoiceRoomsWorkspaceView({ user, onClose, onLogout, isLoggingOut, logoutError, session, renderAudio }: VoiceRoomsWorkspaceProps & { session: PersistentVoiceSession; renderAudio: boolean }) {
  const { api, catalog, presence, voice, selectedRoomId: selected, setSelectedRoomId: setSelected, chatOpen, setChatOpen, toggleChat, chat, profileDirectory, deletedNotice, clearDeletedNotice } = session;
  const [dialog, setDialog] = useState<'create' | 'rename' | 'delete' | null>(null);
  const [name, setName] = useState(''), [saving, setSaving] = useState(false), [failure, setFailure] = useState(''), [notice, setNotice] = useState('');
  const operation = useRef(false), request = useRef<{name:string;id:string} | null>(null), mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const room = catalog.rooms.find(entry => entry.id === selected) ?? catalog.rooms[0] ?? VOICE_ROOMS[0]!;
  useEffect(() => {
    if (!deletedNotice) return;
    setNotice(deletedNotice);
    clearDeletedNotice();
  }, [deletedNotice, clearDeletedNotice]);
  const open = (mode: 'create' | 'rename' | 'delete') => { setName(mode === 'create' ? '' : room.name); setFailure(''); setDialog(mode); };
  const save = async () => {
    if (!api || !dialog || operation.current) return;
    operation.current = true; setSaving(true); setFailure('');
    try {
      if (dialog === 'create') {
        if (!request.current || request.current.name !== name) request.current = {name, id:crypto.randomUUID()};
        const result = await api.request('/api/voice/rooms', {method:'POST',body:{name,requestId:request.current.id},status:[200,201]}) as {room:{id:string}};
        await catalog.refresh();
        if (mounted.current) setSelected(result.room.id);
      } else if (dialog === 'rename') await api.request(`/api/voice/rooms/${room.id}`, {method:'PATCH',body:{name}});
      else await api.request(`/api/voice/rooms/${room.id}`, {method:'DELETE',status:204});
      if (mounted.current) { setDialog(null); request.current = null; }
    } catch (e) { if (mounted.current) setFailure(roomFailure(e)); }
    finally { await catalog.refresh(); operation.current = false; if (mounted.current) setSaving(false); }
  };
  return <main className="app-shell" data-afterlife><AfterlifeScene variant="app" /><div className="messenger-app voice-workspace">
    <div className="messenger-window-chrome"><div className="al3-window-chrome-copy"><strong>SECUBUZZ</strong><span>/ AFTERLIFE V3</span></div><span className="al3-window-chrome-status">Voice rooms</span></div><Ornament variant="ribbon" className="al3-window-ornament" />
    <nav className="messenger-navigation voice-workspace-nav" aria-label="Voice room navigation">
      <span className="al3-rail-brand" aria-hidden="true" />
      <span className="voice-workspace-user" title={user.displayName}>
        <ProfileAvatar displayName={user.displayName} avatar={user.avatar} avatarUrl={user.avatarUrl ?? null} size="sm" />
        <span className="voice-workspace-user-name">{user.displayName}</span>
      </span>
      <Button variant="ghost" size="sm" onClick={onClose}>Back to account</Button>
      <Button variant="outline" size="sm" disabled={isLoggingOut} loading={isLoggingOut} onClick={() => void onLogout()}>Sign Out</Button>
    </nav>
    <section className="messenger-chat-section" aria-label="Voice rooms">
      <ConversationSidebar conversations={[]} activeConversationId={null} mobileListOpen={mobileListOpen} onSelect={() => {}}
        showConversations={false} voiceRooms={<VoiceRoomsSidebar selectedRoomId={selected} joinedRoomId={voice.joinedRoomId} live={voice}
          rooms={catalog.rooms} presence={presence.snapshot} profileDirectory={profileDirectory} onCreate={api ? () => open('create') : undefined} onSelect={(roomId) => { setSelected(roomId); setMobileListOpen(false); }} onLeave={() => void voice.leave()} />} />
      <div className="messenger-main-column voice-main-column">
        {logoutError && <p className="voice-workspace-error" role="alert">{logoutError}</p>}
        {(catalog.error || notice) && <p role="status" className="voice-workspace-error">{catalog.error || notice}</p>}
        <VoiceRoomPanel
          room={room}
          controller={voice}
          user={user}
          onBack={() => setMobileListOpen(true)}
          ownerName={room.ownerId ? (profileDirectory[room.ownerId]?.displayName ?? room.ownerName ?? 'Owner') : undefined}
          onRenameRoom={api && room.ownerId === user.id ? () => open('rename') : undefined}
          onDeleteRoom={api && room.ownerId === user.id ? () => open('delete') : undefined}
          chatOpen={chatOpen}
          onToggleChat={toggleChat}
          onCloseChat={() => setChatOpen(false)}
          chatEnabled={Boolean(api)}
          chat={chat}
          profileDirectory={profileDirectory}
          presence={presence.snapshot}
        />
      </div>
    </section>
    {renderAudio && <VoiceRoomAudio controller={voice} />}
    <Dialog open={dialog !== null} onOpenChange={value => { if (!value && !saving) setDialog(null); }} dismissible={!saving}
      title={dialog === 'delete' ? 'Delete voice room' : dialog === 'rename' ? 'Rename voice room' : 'Create voice room'}
      description={dialog === 'delete' ? 'Everyone in this room will be disconnected. This cannot be undone.' : 'Rooms are shared with all signed-in users. Choose a name from 1 to 64 characters.'}>
      <form onSubmit={e => { e.preventDefault(); void save(); }}>
        {dialog !== 'delete' && <label>Room name<input className="composer-input" aria-label="Room name" value={name} maxLength={64} required disabled={saving} onChange={e => setName(e.target.value)} /></label>}
        {failure && <p role="alert">{failure}</p>}
        <div className="voice-room-dialog-actions"><Button type="button" variant="ghost" disabled={saving} onClick={() => setDialog(null)}>Cancel</Button>
          <Button type="submit" variant={dialog === 'delete' ? 'danger' : 'primary'} disabled={saving || (dialog !== 'delete' && !name.trim())} loading={saving}>{dialog === 'delete' ? 'Delete room' : dialog === 'rename' ? 'Save name' : 'Create room'}</Button></div>
      </form>
    </Dialog>
  </div></main>;
}
