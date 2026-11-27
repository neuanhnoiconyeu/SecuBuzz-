'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AfterlifeScene, PixelBadge } from '@/components/afterlife/AfterlifeUI';
import { FriendsPage } from '@/components/friends/FriendsPage';
import { GroupsPage } from '@/components/groups/GroupsPage';
import { FileManagementCenter } from '@/components/files/FileManagementCenter';
import { ProfileDialog } from '@/components/profile/ProfileDialog';
import { useAuth } from '@/auth/AuthProvider';
import { ApiError, type SessionApi } from '@/api/sessionApi';
import { RemoteProfileService } from '@/profiles/remoteProfileService';
import { RemoteFriendsService } from '@/friends/remoteFriendsService';
import { useCurrentProfile } from '@/hooks/useCurrentProfile';
import { useFriends } from '@/hooks/useFriends';
import { MainNavigation, type MessengerSection } from './MainNavigation';
import { SecureMessagingSession } from '@/security/e2ee/session';
import { SecureConversationPanel } from './SecureConversationPanel';
import { SecureRealtimeWorkspace } from '@/realtime/SecureRealtimeWorkspace';
import {DirectCallsRuntime} from '@/components/calls/DirectCallsRuntime';
import {REAL_ACCOUNT_MESSAGING_CAPABILITIES} from '@/messaging/messagingCapabilities';

interface Resources { version: number; api: SessionApi; profiles: RemoteProfileService; friends: RemoteFriendsService; secure: SecureMessagingSession; live?: SecureRealtimeWorkspace }
function sectionFromHash(): MessengerSection {
  const hash = window.location.hash;
  return hash === '#friends' ? 'friends' : hash === '#groups' ? 'groups' : hash === '#files' ? 'files' : hash === '#security' ? 'security' : hash === '#ai-hub' ? 'ai' : 'chats';
}

/** Real sessions have no demo transport, conversations, AI provider or inferred presence. */
export function RealMessengerWorkspace({ onOpenVoiceRooms, active = true }: { onOpenVoiceRooms?: () => void; active?: boolean } = {}) {
  const auth = useAuth();
  const createApi = auth.createSessionApi;
  const actor = useRef(auth.user).current;
  const [resources, setResources] = useState<Resources | null>(null);
  const resourceVersion = useRef(0);
  useEffect(() => {
    if (!actor) return;
    const api = createApi?.() ?? { actor, request: async () => { throw new ApiError('unavailable'); }, dispose() {} };
    const secure = new SecureMessagingSession(api);
    const live = api.realtimeAuth ? new SecureRealtimeWorkspace(secure, window.location.origin) : undefined;
    live?.start();
    setResources({ version: ++resourceVersion.current, api, profiles: new RemoteProfileService(api), friends: new RemoteFriendsService(api), secure, ...(live ? { live } : {}) });
    return () => { live?.dispose(); secure.dispose(); api.dispose(); };
  }, [actor, createApi]);
  if(!resources)return <p role="status">Opening your workspace…</p>;
  // Hide the conversation workspace, while the single call layer stays visible over Voice Rooms.
  const content=<div hidden={!active}><ConnectedMessenger key={resources.version} resources={resources} active={active} {...(onOpenVoiceRooms ? { onOpenVoiceRooms } : {})}/></div>;
  return resources.live&&actor?<DirectCallsRuntime key={resources.version} client={resources.live.transport} user={actor} sessionApi={resources.api} enabled={REAL_ACCOUNT_MESSAGING_CAPABILITIES.directCalls}>{content}</DirectCallsRuntime>:content;
}

function ConnectedMessenger({ resources, onOpenVoiceRooms, active }: { resources: Resources; onOpenVoiceRooms?: () => void; active: boolean }) {
  const auth = useAuth();
  const profile = useCurrentProfile(resources.profiles);
  const friends = useFriends(resources.friends);
  const [section, setSection] = useState<MessengerSection>('chats');
  const [profileOpen, setProfileOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [groupFocus, setGroupFocus] = useState<string | null>(null);
  useEffect(() => {
    const update = () => setSection(sectionFromHash());
    update(); window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  const selectSection = (value: MessengerSection) => {
    setSection(value);
    window.history.replaceState(null, '', value === 'ai' ? '#ai-hub' : `#${value}`);
  };
  const loadPublicProfile = useCallback((id: string, signal: AbortSignal) => resources.friends.getPublicProfile(id, signal), [resources.friends]);
  const account = profile.profile ?? auth.user;
  return <main className="app-shell real-workspace-shell" data-afterlife>
    <AfterlifeScene variant="app" />
    <div className="messenger-app messenger-app--rail real-messenger">
      <div className="messenger-window-chrome">
        <div className="al3-window-chrome-copy">
          <span className="al3-titlebar-brand">Afterlife</span>
          <span className="al3-titlebar-sub">SecuBuzz</span>
        </div>
        {auth.error && <p role="alert" className="al3-titlebar-alert">{auth.error.message}</p>}
        {account && <span className="sr-only">{`${account.displayName} \u00b7 @${account.username}`}</span>}
        <span className="al3-window-chrome-status">Signed in</span>
      </div>
      <MainNavigation activeSection={section} onSelect={selectSection} mode="remote"
        profile={profile.profile} profileLoading={profile.isLoading} onOpenProfile={() => setProfileOpen(true)}
        pendingRequestCount={friends.snapshot.incomingRequests.length}
        onSignOut={() => void auth.logout()} isSigningOut={auth.pending === 'logout'} />
      <section id="chats" className="messenger-chat-section real-chat-section" hidden={section !== 'chats'} aria-labelledby="real-chats-title">
        <SecureConversationPanel session={resources.secure} live={resources.live} active={active && section === 'chats'} selectedId={conversationId} onSelect={setConversationId} displayName={account?.displayName ?? ''}
          onOpenVoiceRooms={onOpenVoiceRooms} onOpenFriends={() => selectSection('friends')}
          onNewConversation={() => selectSection('friends')} />
      </section>
      <section id="friends" className="messenger-friends-section" hidden={section !== 'friends'} aria-labelledby="friends-page-title">
        <FriendsPage controller={friends} currentUser={account} canMessage={() => true}
          onMessage={async user => { const conversation = await resources.secure.api.createDirect(user.id); await resources.live?.refresh(); setConversationId(conversation.id); selectSection('chats'); }} loadPublicProfile={loadPublicProfile} />
      </section>
      <section id="groups" className="messenger-groups-section" hidden={section !== 'groups'} aria-labelledby="groups-page-title">
        <GroupsPage api={resources.api} secure={resources.secure} currentUserId={auth.user?.id ?? ''}
          displayName={account?.displayName ?? ''} active={section === 'groups'} focusGroupId={groupFocus} />
      </section>
      <section id="files" className="messenger-files-section" hidden={section !== 'files'} aria-labelledby="files-page-title">
        <FileManagementCenter session={resources.secure} api={resources.api} active={section === 'files'}
          onOpenConversation={conversationId => { setConversationId(conversationId); selectSection('chats'); }}
          onOpenGroup={groupId => { setGroupFocus(groupId); selectSection('groups'); }} />
      </section>
      <section id="ai-hub" className="messenger-security-section" hidden={section !== 'ai'} aria-labelledby="real-ai-title">
        <div className="security-page-heading"><h1 id="real-ai-title" className="display-heading display-heading--page">AI Hub</h1>
          <p>AI tools are not connected for this account.</p></div>
        <div className="al3-state al3-state--unavailable">
          <span className="al3-state__mascot" aria-hidden="true" />
          <PixelBadge tone="warning">Not connected</PixelBadge>
          <h2 className="display-heading al3-state__title">The ghost is off duty.</h2>
          <p className="al3-state__copy">
            This account can use encrypted messaging, friends, groups and files. AI tools need an approved
            AI service before they can process text, and nothing is sent anywhere from this screen.
          </p>
        </div>
      </section>
      <section id="security" className="messenger-security-section" hidden={section !== 'security'} aria-labelledby="real-security-title">
        <div className="security-page-heading"><h1 id="real-security-title" className="display-heading display-heading--page">Security</h1>
          <p>Your account uses server-verified sessions. Profile and friendship changes require a security check.</p>
          <p>Secure device keys persist in this browser. Messages use verified key epochs, authenticated live delivery and encrypted REST history. Server-authenticated keys use trust on first use.</p></div>
        <div className="al3-security-grid">
          <article className="al3-security-card"><PixelBadge tone="success">Authenticated</PixelBadge>
            <h3>Account authentication</h3><p>The server confirmed this session. This is not a cryptographic identity verification.</p></article>
          <article className="al3-security-card"><PixelBadge tone="violet">Device keys</PixelBadge>
            <h3>Local key storage</h3><p>Secure device keys persist in this browser and are used for message key epochs.</p></article>
          <article className="al3-security-card"><PixelBadge tone="silver">Delivery</PixelBadge>
            <h3>Encrypted history</h3><p>Messages use authenticated live delivery and encrypted REST history.</p></article>
          <article className="al3-security-card"><PixelBadge tone="warning">Trust</PixelBadge>
            <h3>Key authenticity</h3><p>Server-authenticated keys use trust on first use; verify safety numbers out of band.</p></article>
          <article className="al3-security-card"><PixelBadge tone="silver">Enrollment</PixelBadge>
            <h3>Device enrollment</h3><p>Browser enrollment is explicit in Chats. A saved account session does not by itself prove device trust.</p></article>
        </div>
      </section>
    </div>
    <ProfileDialog mode="remote" open={profileOpen} onOpenChange={setProfileOpen} profile={profile.profile}
      isLoading={profile.isLoading} isSaving={profile.isSaving} error={profile.error} fieldErrors={profile.fieldErrors}
      onRetry={() => void profile.loadProfile()} onSave={profile.updateProfile} onLogout={auth.logout}
      isLoggingOut={auth.pending === 'logout'} logoutError={auth.error?.message ?? null} />
  </main>;
}
