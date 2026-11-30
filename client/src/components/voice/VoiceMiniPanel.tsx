import { ArrowUpRight, Headphones, LogOut, Mic, MicOff, MonitorUp, Volume2 } from 'lucide-react';
import type { AuthUser } from '@/auth/authModel';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import { Button } from '@/components/ui';
import type { PersistentVoiceSession } from '@/voice/usePersistentVoiceSession';
import { VOICE_ROOMS } from '@/voice/voiceRooms';

interface VoiceMiniPanelProps {
  session: PersistentVoiceSession;
  user?: AuthUser | undefined;
  onReturnToRoom(roomId: string): void;
}

const ACTIVE_VOICE_STATUSES = new Set([
  'requesting-token',
  'connecting',
  'connected',
  'reconnecting',
  'leaving',
]);

/** Compact persistent bar shown in Messenger while a Voice Room session stays active. */
export function VoiceMiniPanel({ session, user, onReturnToRoom }: VoiceMiniPanelProps) {
  const { voice, catalog } = session;
  const activeRoomId = voice.targetRoomId;
  if (!activeRoomId || !ACTIVE_VOICE_STATUSES.has(voice.status)) return null;

  const activeRoom =
    catalog.rooms.find((room) => room.id === activeRoomId) ??
    VOICE_ROOMS.find((room) => room.id === activeRoomId);
  const roomName = activeRoom?.name ?? 'Voice Room';

  const joined = voice.status === 'connected' || voice.status === 'reconnecting';
  const reconnecting = voice.status === 'reconnecting';
  const leaving = voice.status === 'leaving';
  const connecting = voice.status === 'connecting' || voice.status === 'requesting-token';
  const microphoneOn = voice.microphoneEnabled;

  const statusText = leaving
    ? 'Disconnecting…'
    : reconnecting
      ? 'Reconnecting…'
      : connecting
        ? 'Connecting…'
        : `Connected · ${voice.participants.length} ${voice.participants.length === 1 ? 'person' : 'people'}`;

  return (
    <aside
      className={`voice-mini-panel ${reconnecting ? 'is-reconnecting' : voice.status === 'connected' ? 'is-connected' : ''}`}
      aria-label={`Active voice room ${roomName}`}
    >
      <div className="voice-mini-panel-info">
        {user ? (
          <ProfileAvatar
            displayName={user.displayName}
            avatar={user.avatar}
            avatarUrl={user.avatarUrl ?? null}
            size="sm"
            className="voice-mini-panel-avatar"
          />
        ) : (
          <span className="voice-mini-panel-icon" aria-hidden="true">
            <Headphones size={16} />
          </span>
        )}
        <div className="voice-mini-panel-copy">
          <strong title={roomName}>{roomName}</strong>
          <span className="voice-mini-panel-status">
            {statusText}
            {voice.screenShareEnabled && (
              <span className="voice-mini-panel-sharing" title="You are sharing your screen">
                <MonitorUp size={12} aria-hidden="true" />
                Sharing
              </span>
            )}
          </span>
        </div>
      </div>

      <div className="voice-mini-panel-actions" role="group" aria-label="Mini voice room controls">
        <Button
          size="sm"
          variant={microphoneOn ? 'secondary' : 'outline'}
          className="voice-mini-btn"
          disabled={!joined || Boolean(reconnecting && !microphoneOn) || voice.pending.audio}
          aria-label={microphoneOn ? 'Mute microphone' : 'Unmute microphone'}
          aria-pressed={microphoneOn}
          leadingIcon={microphoneOn ? <Mic size={15} aria-hidden="true" /> : <MicOff size={15} aria-hidden="true" />}
          onClick={() => void voice.toggleDevice('audio')}
        >
          {microphoneOn ? 'Mute' : 'Unmute'}
        </Button>

        <Button
          size="sm"
          variant="primary"
          className="voice-mini-btn voice-mini-return"
          aria-label="Return to Voice Room"
          leadingIcon={<ArrowUpRight size={15} aria-hidden="true" />}
          onClick={() => onReturnToRoom(activeRoomId)}
        >
          Return to Voice Room
        </Button>

        <Button
          size="sm"
          variant="danger"
          className="voice-mini-btn voice-mini-leave"
          disabled={leaving}
          aria-label="Leave room"
          title="Leave voice room"
          leadingIcon={<LogOut size={15} aria-hidden="true" />}
          onClick={() => void voice.leave()}
        >
          Leave
        </Button>
      </div>

      {voice.needsPlayback && (
        <Button
          size="sm"
          variant="outline"
          className="voice-mini-playback"
          leadingIcon={<Volume2 size={14} aria-hidden="true" />}
          onClick={() => void voice.enablePlayback()}
        >
          Enable sound
        </Button>
      )}

      {voice.errors.audio && (
        <p className="voice-mini-error" role="alert">
          {voice.errors.audio}
        </p>
      )}
    </aside>
  );
}
