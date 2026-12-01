import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize, Minimize, Mic, MicOff, MonitorUp, VideoOff, VolumeX } from 'lucide-react';
import type { AuthUser } from '@/auth/authModel';
import { ProfileAvatar } from '@/components/profile/ProfileAvatar';
import type { ProfileAvatarId } from '@/profiles/profileModel';
import type { VoiceParticipant } from '@/voice/useLiveVoiceRoom';
import { DEFAULT_PARTICIPANT_AUDIO, type ParticipantAudioPreference } from '@/voice/participantAudio';
import type { VoiceRoomUserVisualProfile } from './VoiceRoomChatPanel';
import { VoiceVideo, type VideoPlaybackState } from './VoiceMedia';
import { VoiceParticipantAudioMenu } from './VoiceParticipantAudioMenu';

type NativeFullscreenVideo = HTMLVideoElement & {
  webkitEnterFullscreen?(): void;
  webkitExitFullscreen?(): void;
  webkitDisplayingFullscreen?: boolean;
  webkitSupportsFullscreen?: boolean;
};
function resolveParticipantVisual(
  person: VoiceParticipant,
  user: AuthUser,
  profileDirectory?: Readonly<Record<string, VoiceRoomUserVisualProfile>> | undefined,
): { displayName: string; avatar: ProfileAvatarId; avatarUrl: string | null } {
  if (person.isLocal) {
    return {
      displayName: profileDirectory?.[user.id]?.displayName ?? user.displayName,
      avatar: user.avatar,
      avatarUrl: user.avatarUrl ?? null,
    };
  }
  const override = person.userId ? profileDirectory?.[person.userId] : undefined;
  return {
    displayName: override?.displayName ?? person.name,
    avatar: override?.avatar ?? person.avatar ?? 'initials',
    avatarUrl: override && override.avatarUrl !== undefined ? override.avatarUrl : (person.avatarUrl ?? null),
  };
}

export function VoiceParticipantAvatar({
  person,
  user,
  size = 'lg',
  profileDirectory,
}: {
  person: VoiceParticipant;
  user: AuthUser;
  size?: 'sm' | 'lg';
  profileDirectory?: Readonly<Record<string, VoiceRoomUserVisualProfile>> | undefined;
}) {
  const visual = resolveParticipantVisual(person, user, profileDirectory);
  return <ProfileAvatar displayName={visual.displayName} avatar={visual.avatar} avatarUrl={visual.avatarUrl} size={size} />;
}

export function VoiceParticipantTile({
  person,
  user,
  profileDirectory,
  preview = false,
  previewStream = null,
  audioPreference,
  audioMenuOpen = false,
  onAudioMenuOpenChange,
  onToggleLocalMute,
  onVolumeChange,
  onResetVolume,
}: {
  person: VoiceParticipant;
  user: AuthUser;
  profileDirectory?: Readonly<Record<string, VoiceRoomUserVisualProfile>> | undefined;
  preview?: boolean;
  previewStream?: MediaStream | null;
  audioPreference?: ParticipantAudioPreference | undefined;
  audioMenuOpen?: boolean;
  onAudioMenuOpenChange?: ((open: boolean) => void) | undefined;
  onToggleLocalMute?: ((participantId: string) => void) | undefined;
  onVolumeChange?: ((participantId: string, volume: number) => void) | undefined;
  onResetVolume?: ((participantId: string) => void) | undefined;
}) {
  const visual = resolveParticipantVisual(person, user, profileDirectory);
  const card = useRef<HTMLDivElement>(null);
  const source = person.video ?? previewStream;
  const hasVideo = Boolean(source);
  const [playback, setPlayback] = useState<{ source: typeof source; state: VideoPlaybackState }>({ source: null, state: 'loading' });
  const videoState = playback.source === source ? playback.state : 'loading';
  const onPlaybackState = useCallback((state: VideoPlaybackState) => setPlayback({ source, state }), [source]);
  const [fullscreen, setFullscreen] = useState(false);
  const [supported, setSupported] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const requests = useRef({ version: 0, busy: false }).current;

  useEffect(() => {
    const element = card.current;
    const video = element?.querySelector<NativeFullscreenVideo>('video');
    requests.busy = false; setFullscreenError(null);
    const sync = () => {
      setFullscreen(Boolean(element && (document.fullscreenElement === element || video?.webkitDisplayingFullscreen)));
      setSupported(Boolean(element?.requestFullscreen && document.fullscreenEnabled !== false) ||
        Boolean(video?.webkitEnterFullscreen && video.webkitSupportsFullscreen !== false));
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    video?.addEventListener('webkitbeginfullscreen', sync); video?.addEventListener('webkitendfullscreen', sync);
    video?.addEventListener('loadedmetadata', sync);
    return () => {
      ++requests.version; requests.busy = false;
      document.removeEventListener('fullscreenchange', sync);
      video?.removeEventListener('webkitbeginfullscreen', sync); video?.removeEventListener('webkitendfullscreen', sync);
      video?.removeEventListener('loadedmetadata', sync);
      if (element && document.fullscreenElement === element) void document.exitFullscreen?.().catch(() => {});
      if (video?.webkitDisplayingFullscreen) { try { video.webkitExitFullscreen?.(); } catch { /* Native controls may already have closed. */ } }
    };
  }, [hasVideo, requests]);

  const toggleFullscreen = async () => {
    const element = card.current;
    const video = element?.querySelector<NativeFullscreenVideo>('video');
    if (!element || requests.busy) return;
    const request = ++requests.version;
    requests.busy = true; setFullscreenError(null);
    try {
      if (document.fullscreenElement === element) await document.exitFullscreen();
      else if (video?.webkitDisplayingFullscreen) video.webkitExitFullscreen?.();
      else if (element.requestFullscreen && document.fullscreenEnabled !== false) await element.requestFullscreen();
      else if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
      else throw new Error('Fullscreen unavailable.');
      if (request !== requests.version || !element.isConnected) {
        if (document.fullscreenElement === element) await document.exitFullscreen();
        return;
      }
      setFullscreen(document.fullscreenElement === element || Boolean(video?.webkitDisplayingFullscreen));
    } catch {
      if (request === requests.version) setFullscreenError('Fullscreen could not be opened. Voice stays connected.');
    } finally { if (request === requests.version) requests.busy = false; }
  };

  const preference = audioPreference ?? DEFAULT_PARTICIPANT_AUDIO;
  const hasAudioControls = !person.isLocal && Boolean(onToggleLocalMute && onVolumeChange && onResetVolume && onAudioMenuOpenChange);
  const cameraState = !person.cameraEnabled && !hasVideo ? 'off' : videoState === 'error' ? 'error' : hasVideo && videoState === 'ready' ? 'live' : 'loading';
  return <div ref={card} className={`voice-self-card voice-participant-tile ${person.speaking ? 'is-speaking' : ''} ${hasAudioControls && preference.muted ? 'is-local-muted' : ''} ${hasAudioControls && audioMenuOpen ? 'has-open-menu' : ''}`.trim()}
    data-participant-id={person.id} data-camera={cameraState} data-local-muted={hasAudioControls && preference.muted ? 'true' : undefined}
    aria-label={person.speaking ? `${visual.displayName}, speaking` : visual.displayName}
    onContextMenu={hasAudioControls ? (event) => { event.preventDefault(); onAudioMenuOpenChange!(true); } : undefined}>
    <div className="voice-tile-media">
      {person.video ? <VoiceVideo track={person.video} local={person.isLocal} label={person.isLocal ? 'Your camera' : `${visual.displayName}'s camera`} onPlaybackState={onPlaybackState} />
        : previewStream ? <VoiceVideo stream={previewStream} local label="Your local camera preview" onPlaybackState={onPlaybackState} /> : null}
      {cameraState !== 'live' && <div className="voice-tile-placeholder">
        <VoiceParticipantAvatar person={person} user={user} profileDirectory={profileDirectory} />
        <span>{cameraState === 'off' ? <><VideoOff size={13} aria-hidden="true" />Camera off</> : cameraState === 'error' ? 'Video unavailable · Voice continues' : 'Waiting for video…'}</span>
      </div>}
    </div>
    {(hasVideo || fullscreen) && <button type="button" className="voice-fullscreen-button" onClick={() => void toggleFullscreen()}
      disabled={!supported && !fullscreen} aria-label={`${fullscreen ? 'Exit fullscreen for' : 'Fullscreen video for'} ${visual.displayName}`}
      title={supported ? fullscreen ? 'Exit fullscreen' : 'Fullscreen video' : 'Fullscreen unavailable in this browser'}>
      {fullscreen ? <Minimize size={18} aria-hidden="true" /> : <Maximize size={18} aria-hidden="true" />}
    </button>}
    {fullscreenError && <p className="voice-fullscreen-error" role="alert">{fullscreenError}</p>}
    <div className="voice-self-caption"><span>{visual.displayName}<small>{person.speaking ? 'Speaking' : person.isLocal ? preview ? 'You · Local preview' : 'You' : 'Participant'}{hasAudioControls && preference.muted ? ' · Muted for you' : hasAudioControls && preference.volume !== 100 ? ` · ${preference.volume}%` : ''}</small></span>
      <span className="voice-caption-icons">
        {person.screenShareEnabled && <MonitorUp size={15} className="voice-sharing-icon" aria-label="Sharing screen" />}
        {hasAudioControls && preference.muted && <VolumeX size={15} className="voice-local-muted-icon" aria-label="Muted for you" />}
        {person.microphoneEnabled ? <Mic size={17} aria-label={preview ? 'Local microphone on' : 'Microphone on'} /> : <MicOff size={17} aria-label="Microphone muted" />}
        {hasAudioControls && (
          <VoiceParticipantAudioMenu
            participantId={person.id}
            participantName={visual.displayName}
            preference={preference}
            open={audioMenuOpen}
            onOpenChange={(open) => onAudioMenuOpenChange!(open)}
            onToggleMute={() => onToggleLocalMute!(person.id)}
            onVolumeChange={(value) => onVolumeChange!(person.id, value)}
            onResetVolume={() => onResetVolume!(person.id)}
          />
        )}
      </span>
    </div>
  </div>;
}
