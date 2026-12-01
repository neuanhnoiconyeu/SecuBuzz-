import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { ChevronLeft, Headphones, LogOut, MessageSquare, Mic, MicOff, MonitorOff, MonitorUp, Users, Video, VideoOff, Volume2, Wifi, WifiOff } from 'lucide-react';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { Button } from '@/components/ui';
import type { AuthUser } from '@/auth/authModel';
import type { VoiceRoom } from '@/voice/voiceRooms';
import type { VoiceRoomsController } from '@/voice/useVoiceRooms';
import type { LiveVoiceRoomController, VoiceParticipant } from '@/voice/useLiveVoiceRoom';
import type { VoiceRoomChatController } from '@/voice/useVoiceRoomChat';
import { EMPTY_VOICE_CHAT_ROOM_STATE, type VoiceRoomPresenceSnapshot } from '@/voice/voiceChatTypes';
import { DEFAULT_PARTICIPANT_AUDIO } from '@/voice/participantAudio';
import { VoiceParticipantTile } from './VoiceParticipantTile';
import { VoiceRoomChatPanel, type VoiceRoomUserVisualProfile } from './VoiceRoomChatPanel';
import { VoiceScreenShareViewer } from './VoiceScreenShareViewer';
interface VoiceRoomPanelProps {
  room: VoiceRoom;
  controller: VoiceRoomsController | LiveVoiceRoomController;
  user: AuthUser;
  onBack(): void;
  ownerName?: string | undefined;
  onRenameRoom?: (() => void) | undefined;
  onDeleteRoom?: (() => void) | undefined;
  chatOpen?: boolean;
  onToggleChat?(): void;
  onCloseChat?(): void;
  chatEnabled?: boolean;
  chat?: VoiceRoomChatController;
  profileDirectory?: Readonly<Record<string, VoiceRoomUserVisualProfile>> | undefined;
  presence?: VoiceRoomPresenceSnapshot | undefined;
}

export function VoiceRoomPanel({
  room,
  controller,
  user,
  onBack,
  ownerName,
  onRenameRoom,
  onDeleteRoom,
  chatOpen = false,
  onToggleChat,
  onCloseChat,
  chatEnabled = false,
  chat,
  profileDirectory,
  presence,
}: VoiceRoomPanelProps) {
  // Depend on the session-bound loader, not the controller object recreated by each render.
  const downloadAttachmentBlob = chat?.downloadAttachmentBlob;
  const fetchAttachment = useCallback<NonNullable<ComponentProps<typeof VoiceRoomChatPanel>['onFetchAttachment']>>(
    (attachment, signal) => {
      if (!downloadAttachmentBlob) throw new Error('Room attachments are unavailable.');
      return downloadAttachmentBlob(room.id, attachment, signal);
    },
    [downloadAttachmentBlob, room.id],
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const [openAudioMenu, setOpenAudioMenu] = useState<{ participantId: string; surface: 'tile' } | null>(null);
  const live = controller.mode === 'live' ? controller : null;
  const local = controller.mode === 'local-preview' ? controller : null;
  const joined = controller.joinedRoomId === room.id;
  const thisAttempt = live?.targetRoomId === room.id;
  const connecting = thisAttempt && (live?.status === 'requesting-token' || live?.status === 'connecting');
  const reconnecting = thisAttempt && live?.status === 'reconnecting';
  const microphoneOn = joined && (live ? live.microphoneEnabled : Boolean(local?.streams.audio));
  const cameraOn = joined && (live ? live.cameraEnabled : Boolean(local?.streams.video));
  const screenShareOn = joined && Boolean(live?.screenShareEnabled);
  const streams = joined && live ? live.streams.map((stream) => {
    const person = live.participants.find((entry) => entry.id === stream.participantId);
    const displayName = person?.isLocal ? (profileDirectory?.[user.id]?.displayName ?? user.displayName) : person?.userId ? profileDirectory?.[person.userId]?.displayName : undefined;
    return displayName ? { ...stream, participantName: displayName } : stream;
  }) : [];
  const watchedStream = live && live.watchedStreamId ? streams.find((entry) => entry.id === live.watchedStreamId && !entry.isLocal) ?? null : null;
  const participants: VoiceParticipant[] = useMemo(() => (
    !joined ? [] : live ? live.participants : [{ id: user.id, name: user.displayName,
      isLocal: true, microphoneEnabled: microphoneOn, cameraEnabled: cameraOn, speaking: false, video: null }]
  ), [joined, live, user.id, user.displayName, microphoneOn, cameraOn]);
  const connectionLabel = !live ? 'Voice unavailable' : live.status === 'disabled' ? 'Voice unavailable' : connecting ? 'Connecting'
    : reconnecting ? 'Reconnecting' : joined && live.status === 'connected' ? 'Connected' : live.status === 'leaving' ? 'Leaving' : 'Not connected';
  const waitingLabel = !live ? joined ? 'Waiting alone · Local preview' : 'Room available · Not joined'
    : live.status === 'leaving' ? 'Leaving voice…' : connecting ? 'Connecting to voice…' : reconnecting ? 'Reconnecting to voice…' : joined ? participants.length === 1 ? 'Connected · Waiting alone' : 'Connected'
      : live.status === 'disabled' ? 'Live voice unavailable' : 'Room available · Not joined';
  useEffect(() => { heading.current?.focus(); setOpenAudioMenu(null); }, [room.id]);
  useEffect(() => {
    if (!joined) { setOpenAudioMenu(null); return; }
    if (openAudioMenu && !participants.some((entry) => entry.id === openAudioMenu.participantId && !entry.isLocal)) {
      setOpenAudioMenu(null);
    }
  }, [joined, participants, openAudioMenu]);

  const roomChatState = chat?.byRoomId[room.id] ?? EMPTY_VOICE_CHAT_ROOM_STATE;
  const unreadChatCount = roomChatState.unreadCount;
  const showChatSidebar = Boolean(chat && chatOpen);
  const preJoinPresence = live && !joined && presence?.status === 'available'
    ? (presence.rooms[room.id] ?? null)
    : null;
  const headerCount = joined && (!live || live.status === 'connected') ? participants.length : !live ? 0
    : presence?.status === 'available' ? (presence.rooms[room.id]?.count ?? null) : null;

  return <section className={`voice-room-panel ${showChatSidebar ? 'has-chat' : ''}`.trim()} aria-labelledby="voice-room-name">
    <header className="voice-panel-header">
      <button type="button" className="mobile-chat-back" aria-label="Back to conversations and voice rooms" onClick={onBack}><ChevronLeft size={21} aria-hidden="true" /></button>
      <span className="voice-header-icon"><Volume2 size={21} aria-hidden="true" /></span>
      <div className="voice-panel-title-wrap">
        <div className="voice-panel-title-row">
          <h1 id="voice-room-name" className="display-heading" ref={heading} tabIndex={-1}>{room.name}</h1>
          {ownerName && <span className="voice-owner-pill">Owner: {ownerName}</span>}
        </div>
        <div className="voice-panel-status-row">
          {live && joined && live.status === 'connected' ? (
            <span className="voice-connection-state is-connected" role="status">
              <Wifi size={13} aria-hidden="true" />
              {waitingLabel}
            </span>
          ) : (
            <>
              <span className="voice-connection-state">
                <WifiOff size={13} aria-hidden="true" />
                {connectionLabel}
              </span>
              <span className="voice-status-note" role="status">{waitingLabel}</span>
            </>
          )}
          <span
            className="voice-participant-pill"
            aria-label={headerCount !== null
              ? `${headerCount} ${headerCount === 1 ? 'participant' : 'participants'} in room`
              : 'Participant count unavailable'}
          >
            <Users size={12} aria-hidden="true" />
            {headerCount !== null ? headerCount : 'Unavailable'}
          </span>
        </div>
      </div>
      <div className="voice-panel-header-actions">
        {onRenameRoom && <Button size="sm" variant="ghost" onClick={onRenameRoom}>Rename room</Button>}
        {onDeleteRoom && <Button size="sm" variant="ghost" onClick={onDeleteRoom}>Delete room</Button>}
        {onToggleChat && (
          <Button
            size="sm"
            variant={showChatSidebar ? 'secondary' : 'outline'}
            className="voice-chat-toggle"
            aria-expanded={showChatSidebar}
            aria-controls="voice-room-chat-panel"
            aria-label={showChatSidebar ? 'Close room chat' : 'Open room chat'}
            leadingIcon={<MessageSquare size={15} aria-hidden="true" />}
            onClick={onToggleChat}
          >
            Chat
            {unreadChatCount > 0 && !showChatSidebar && (
              <span className="voice-chat-badge" aria-label={`${unreadChatCount} unread messages`}>
                {unreadChatCount > 99 ? '99+' : unreadChatCount}
              </span>
            )}
          </Button>
        )}
      </div>
    </header>
    <div className="voice-panel-content">
      <div className="voice-panel-main">
        <div className="voice-panel-body">
      {watchedStream && live && <VoiceScreenShareViewer stream={watchedStream} onStopWatching={live.stopWatching} />}
      {joined && streams.length > 0 && (
        <section className="voice-streams" aria-label="Shared screens">
          {streams.map((stream) => {
            const watching = watchedStream?.id === stream.id;
            return (
              <div key={stream.id} className={`voice-stream-card ${watching ? 'is-watching' : ''}`} data-stream-id={stream.id}>
                <MonitorUp size={16} aria-hidden="true" />
                <div className="voice-stream-meta">
                  <strong>{stream.participantName}{stream.isLocal ? ' (you)' : ''}</strong>
                  <span>{stream.isLocal ? 'You are sharing your screen' : watching ? 'Watching stream' : 'Sharing screen'}</span>
                </div>
                {stream.isLocal ? (
                  <Button size="sm" variant="outline" onClick={() => void live?.toggleDevice('screen')}>Stop sharing</Button>
                ) : watching ? (
                  <Button size="sm" variant="outline" aria-label={`Stop watching ${stream.participantName}'s screen`} onClick={() => live?.stopWatching()}>Stop watching</Button>
                ) : (
                  <Button size="sm" variant="primary" aria-label={`Watch ${stream.participantName}'s screen`} onClick={() => live?.watchStream(stream.id)}>Watch stream</Button>
                )}
              </div>
            );
          })}
        </section>
      )}
      <div className={`voice-stage ${participants.length > 1 ? 'has-participants' : ''}`} data-participant-count={participants.length}>
        {joined ? participants.map((person) => <VoiceParticipantTile key={person.id} person={person} user={user}
          profileDirectory={profileDirectory}
          preview={Boolean(local)} previewStream={person.isLocal && cameraOn ? local?.streams.video ?? null : null}
          audioPreference={live && !person.isLocal ? (live.participantAudio[person.id] ?? DEFAULT_PARTICIPANT_AUDIO) : undefined}
          audioMenuOpen={openAudioMenu?.participantId === person.id && openAudioMenu.surface === 'tile'}
          onAudioMenuOpenChange={live && !person.isLocal ? (open) => setOpenAudioMenu(open ? { participantId: person.id, surface: 'tile' } : null) : undefined}
          onToggleLocalMute={live && !person.isLocal ? live.toggleParticipantMuted : undefined}
          onVolumeChange={live && !person.isLocal ? live.setParticipantVolume : undefined}
          onResetVolume={live && !person.isLocal ? live.resetParticipantVolume : undefined} />) : <div className="voice-empty-stage">
          <span className="voice-empty-icon"><Headphones size={34} strokeWidth={1.4} aria-hidden="true" /></span>
          <p>{live?.status === 'disabled' ? live.connectionError : chatEnabled ? 'Ready to join voice or use room chat.' : 'Ready to join voice.'}</p>
          {preJoinPresence && preJoinPresence.participants.length > 0 ? (
            <ul className="voice-prejoin-list" aria-label={`Active participants in ${room.name}`}>
              {preJoinPresence.participants.map((person) => {
                const visual = person.userId ? profileDirectory?.[person.userId] : undefined;
                const displayName = (person.userId ? profileDirectory?.[person.userId]?.displayName?.trim() : undefined) || person.displayName;
                return (
                <li key={person.id} className="voice-prejoin-chip">
                  <ProfileAvatar
                    displayName={displayName}
                    avatar={visual?.avatar ?? person.avatar}
                    avatarUrl={visual?.avatarUrl !== undefined ? visual.avatarUrl : person.avatarUrl}
                    size="sm"
                  />
                  <span>{displayName}</span>
                </li>
                );
              })}
            </ul>
          ) : live && live.status !== 'disabled' && preJoinPresence === null ? (
            <p className="voice-prejoin-unavailable">Presence unavailable.</p>
          ) : null}
          <Button disabled={Boolean(live && (!live.canJoin || connecting))} loading={Boolean(connecting)} leadingIcon={<Headphones size={17} aria-hidden="true" />}
            onClick={() => void controller.join(room.id)}>{connecting ? 'Connecting' : controller.joinedRoomId || (live?.targetRoomId && !thisAttempt) ? 'Switch to this room' : 'Join room'}</Button>
        </div>}
      </div>
      {live && joined && live.needsPlayback && (
        <div className="voice-playback-banner">
          <Button variant="outline" onClick={() => void live.enablePlayback()} leadingIcon={<Volume2 size={17} aria-hidden="true" />}>Enable sound</Button>
        </div>
      )}
    </div>
    <footer className="voice-controls">
      <div className="voice-control-buttons">
        <Button variant={microphoneOn ? 'secondary' : 'outline'} disabled={!joined || Boolean(reconnecting && !microphoneOn)} loading={joined && controller.pending.audio}
          aria-label={microphoneOn ? 'Mute microphone' : 'Unmute microphone'} aria-pressed={microphoneOn}
          leadingIcon={microphoneOn ? <Mic size={19} aria-hidden="true" /> : <MicOff size={19} aria-hidden="true" />} onClick={() => void controller.toggleDevice('audio')}>
          {joined && controller.pending.audio ? microphoneOn ? 'Muting' : 'Requesting microphone' : microphoneOn ? 'Mute' : 'Unmute'}</Button>
        <Button variant={cameraOn ? 'secondary' : 'outline'} disabled={!joined || Boolean(reconnecting && !cameraOn)} loading={joined && controller.pending.video}
          aria-label={cameraOn ? 'Turn camera off' : 'Turn camera on'} aria-pressed={cameraOn}
          leadingIcon={cameraOn ? <Video size={19} aria-hidden="true" /> : <VideoOff size={19} aria-hidden="true" />} onClick={() => void controller.toggleDevice('video')}>
          {joined && controller.pending.video ? 'Updating camera' : cameraOn ? 'Camera on' : 'Camera off'}</Button>
        <Button variant={screenShareOn ? 'secondary' : 'outline'} disabled={!joined || !live || Boolean(reconnecting && !screenShareOn)} loading={joined && Boolean(live?.pending.screen)}
          aria-label={screenShareOn ? 'Stop sharing screen' : 'Share screen'} aria-pressed={screenShareOn}
          leadingIcon={screenShareOn ? <MonitorOff size={19} aria-hidden="true" /> : <MonitorUp size={19} aria-hidden="true" />} onClick={() => void live?.toggleDevice('screen')}>
          {joined && live?.pending.screen ? 'Updating screen' : screenShareOn ? 'Stop sharing' : 'Share screen'}</Button>
        <Button variant="danger" disabled={!joined && !connecting} leadingIcon={<LogOut size={19} aria-hidden="true" />} onClick={() => void controller.leave()}>
          {connecting ? 'Cancel join' : 'Leave room'}</Button>
      </div>
      {joined && Object.entries(controller.errors).map(([device, message]) => message && <p key={device} className="voice-device-error" role="alert">{message}</p>)}
      {live?.connectionError && live.status !== 'disabled' && <p className="voice-device-error" role="alert">{live.connectionError}</p>}
      <p className="voice-controls-note">{!live ? 'Microphone and camera start off. Nothing is transmitted.' : joined ? microphoneOn ? 'Microphone on. Use Mute to stop transmitting audio.' : 'Your microphone is muted. You can still listen.' : 'Joining turns on your microphone. Camera starts off.'}{live && <> · <span title="LiveKit transport encryption is used. End-to-end media encryption is not enabled." aria-label="Transport-encrypted · No E2EE">🔒 Transport-encrypted</span></>}</p>
        </footer>
      </div>
      {showChatSidebar && chat && (
        <VoiceRoomChatPanel
          room={room}
          currentUserId={user.id}
          chatEnabled={chatEnabled}
          roomState={roomChatState}
          draft={chat.draftsByRoomId[room.id] ?? ''}
          profileDirectory={profileDirectory}
          onDraftChange={(value) => chat.setDraft(room.id, value)}
          onUploadAttachment={(file, signal, durationSeconds) => chat.uploadAttachment(room.id, file, signal, durationSeconds)}
          onFetchAttachment={fetchAttachment}
          onSend={(body, options) => chat.sendMessage(room.id, body, options)}
          onEditMessage={(messageId, body) => chat.editMessage(room.id, messageId, body)}
          onDeleteMessage={(messageId) => chat.deleteMessage(room.id, messageId)}
          onLoadOlder={() => chat.loadOlder(room.id)}
          onRetry={() => (roomChatState.loaded ? chat.reconcileNew(room.id) : chat.loadInitial(room.id))}
          onClose={() => onCloseChat?.()}
        />
      )}
    </div>
  </section>;
}
