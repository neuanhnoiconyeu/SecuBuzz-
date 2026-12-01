'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ApiRealtimeConnection } from '@/components/messenger/ApiRealtimeConnection';
import { VoiceMiniPanel } from '@/components/voice/VoiceMiniPanel';
import { VoiceRoomAudio } from '@/components/voice/VoiceMedia';
import { VoiceRoomsWorkspace } from '@/components/voice/VoiceRoomsWorkspace';
import { usePersistentVoiceSession } from '@/voice/usePersistentVoiceSession';
import { createVoiceRealtimeBus, type VoiceRealtimeBus } from '@/voice/voiceChatTypes';
import { developmentCallingEnabled } from '@/dev/calling/developmentCalling';
import { DevelopmentCallingTestView } from '@/dev/calling/DevelopmentCallingTestView';
import { AuthLoading } from '@/components/auth/AuthShell';
import { MessengerApp } from '@/components/messenger/MessengerApp';
import { RealMessengerWorkspace } from '@/components/messenger/RealMessengerWorkspace';
import { useAuth } from './AuthProvider';
import { createDemoMessengerSession, type DemoMessengerSession } from './messengerSession';
import type { AuthUser } from './authModel';

function DemoWorkspace({ user }: { user: AuthUser }) {
  const auth = useAuth();
  const initialUser = useRef(user).current;
  const [session, setSession] = useState<DemoMessengerSession | null>(null);
  useEffect(() => {
    const resources = createDemoMessengerSession(initialUser);
    setSession(resources);
    return () => resources.dispose();
  }, [initialUser]);
  if (!session) return <AuthLoading message="Opening your demo workspace…" />;
  return <MessengerApp session={session} onLogout={auth.logout} isLoggingOut={auth.pending === 'logout'}
    logoutError={auth.error?.message ?? null} />;
}

function VoiceSessionHost({ user, open, realtimeBus, miniPanelContainer, onClose, onReturn, onLogout, isLoggingOut, logoutError, onMediaBusy }: {
  user: AuthUser;
  open: boolean;
  realtimeBus: VoiceRealtimeBus;
  miniPanelContainer: HTMLDivElement | null;
  onClose(): void;
  onReturn(): void;
  onLogout(): Promise<boolean>;
  isLoggingOut: boolean;
  logoutError: string | null;
  onMediaBusy(busy: boolean): void;
}) {
  const session = usePersistentVoiceSession(user, { workspaceOpen: open, realtimeBus });
  const busy = Boolean(session.voice.targetRoomId && ['requesting-token', 'connecting', 'connected', 'reconnecting', 'leaving'].includes(session.voice.status));
  useEffect(() => { onMediaBusy(busy); }, [busy, onMediaBusy]);
  const handleReturnToRoom = (roomId: string) => {
    session.setSelectedRoomId(roomId);
    onReturn();
  };
  const miniPanel = !open ? <VoiceMiniPanel session={session} user={user} onReturnToRoom={handleReturnToRoom} /> : null;
  return <>
    {open && <ApiRealtimeConnection user={user} enableDirectCalls={false}><VoiceRoomsWorkspace user={user}
      onClose={onClose} onLogout={onLogout}
      isLoggingOut={isLoggingOut} logoutError={logoutError} session={session} /></ApiRealtimeConnection>}
    {miniPanelContainer ? createPortal(miniPanel, miniPanelContainer) : miniPanel}
    <VoiceRoomAudio controller={session.voice} />
  </>;
}

function ApiWorkspace({ user }: { user: AuthUser }) {
  const auth = useAuth();
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [voiceActivated, setVoiceActivated] = useState(false);
  const [voiceDockEl, setVoiceDockEl] = useState<HTMLDivElement | null>(null);
  const [communityVoiceBusy, setCommunityVoiceBusy] = useState(false);
  const voiceRealtimeBus = useRef(createVoiceRealtimeBus()).current;
  // Community voice rooms have an independent activation gate. Direct calls do not enable them.
  const voiceRoomsEnabled = process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED === 'true' && process.env.NEXT_PUBLIC_LEGACY_VOICE_ROOMS_ENABLED !== 'false';
  if (developmentCallingEnabled()) return <DevelopmentCallingTestView user={user} />;
  // Keep the DATA session and drafts mounted while browsing the separate media workspace.
  // The legacy calling socket must not replace DATA's authenticated v2 messaging transport.
  return <>
    <RealMessengerWorkspace active={!voiceOpen} voiceRealtimeBus={voiceRealtimeBus} voiceDockRef={setVoiceDockEl} communityVoiceBusy={communityVoiceBusy}
      {...(voiceRoomsEnabled ? { onOpenVoiceRooms: () => { setVoiceActivated(true); setVoiceOpen(true); } } : {})} />
    {voiceRoomsEnabled && voiceActivated && <VoiceSessionHost user={user} open={voiceOpen} realtimeBus={voiceRealtimeBus} miniPanelContainer={voiceDockEl}
      onClose={() => setVoiceOpen(false)} onReturn={() => setVoiceOpen(true)}
      onMediaBusy={setCommunityVoiceBusy}
      onLogout={auth.logout} isLoggingOut={auth.pending === 'logout'} logoutError={auth.error?.message ?? null} />}
  </>;
}

export function AuthenticatedWorkspace() {
  const auth = useAuth();
  if (auth.status !== 'authenticated' || !auth.user) return null;
  if (auth.mode === 'demo' && auth.user.isDemo) return <DemoWorkspace key={auth.sessionVersion} user={auth.user} />;
  if (auth.mode !== 'api' || auth.user.isDemo) return null;
  return <ApiWorkspace key={auth.sessionVersion} user={auth.user} />;
}
