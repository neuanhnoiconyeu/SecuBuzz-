'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { AfterlifeScene, PixelBadge } from '@/components/afterlife/AfterlifeUI';
import { Button } from '@/components/ui';
import { FriendsPage } from '@/components/friends/FriendsPage';
import { GroupsPage } from '@/components/groups/GroupsPage';
import type { GroupActivity } from '@/groups/useBackgroundGroupActivity';
import { GroupVoiceRoom } from '@/components/groups/GroupVoiceRoom';
import type { RemoteGroup } from '@/groups/groupModel';
import { isCallFinished } from '@/calls/directCallMachine';
import { FileManagementCenter } from '@/components/files/FileManagementCenter';
import { AIHub } from '@/components/ai/AIHub';
import { createAIProvider } from '@/ai/demoAIProvider';
import { AI_REMOTE_DISCLOSURE } from '@/ai/remoteAIProvider';
import type { AISessionConsentScope } from '@/ai/sessionConsent';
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
import {DirectCallsRuntime, useDirectCalls} from '@/components/calls/DirectCallsRuntime';
import {REAL_ACCOUNT_MESSAGING_CAPABILITIES} from '@/messaging/messagingCapabilities';
import { useRealtimeNotifications } from '@/hooks/useRealtimeNotifications';
import { useConversationBuzz } from '@/hooks/useConversationBuzz';
import { ActivityToast } from './ActivityToast';
import { NotificationSoundProvider, NotificationSoundToggle, useNotificationAudio } from '@/notifications/NotificationSoundProvider';
import { useBrowserTabNotifications } from '@/notifications/useBrowserTabNotifications';
import type { VoiceRealtimeBus } from '@/voice/voiceChatTypes';

interface Resources { version: number; api: SessionApi; profiles: RemoteProfileService; friends: RemoteFriendsService; secure: SecureMessagingSession; live?: SecureRealtimeWorkspace }
function sectionFromHash(): MessengerSection {
  const hash = window.location.hash;
  return hash === '#friends' ? 'friends' : hash === '#groups' ? 'groups' : hash === '#files' ? 'files' : hash === '#security' ? 'security' : hash === '#ai-hub' ? 'ai' : 'chats';
}

/** Real sessions have no demo transport, conversations, AI provider or inferred presence. */
export function RealMessengerWorkspace({ onOpenVoiceRooms, active = true, voiceRealtimeBus, voiceDockRef, communityVoiceBusy = false }: {
  onOpenVoiceRooms?: () => void; active?: boolean; voiceRealtimeBus?: VoiceRealtimeBus;
  voiceDockRef?: (node: HTMLDivElement | null) => void; communityVoiceBusy?: boolean;
} = {}) {
  const auth = useAuth();
  const createApi = auth.createSessionApi;
  const actor = useRef(auth.user).current;
  const [resources, setResources] = useState<Resources | null>(null);
  const [groupVoiceBusy, setGroupVoiceBusy] = useState(false);
  const resourceVersion = useRef(0);
  const voiceBusRef = useRef(voiceRealtimeBus);
  voiceBusRef.current = voiceRealtimeBus;
  useEffect(() => {
    if (!actor) return;
    const api = createApi?.() ?? { actor, request: async () => { throw new ApiError('unavailable'); }, dispose() {} };
    const secure = new SecureMessagingSession(api);
    const live = api.realtimeAuth ? new SecureRealtimeWorkspace(secure, window.location.origin) : undefined;
    const unsubscribeVoice = live?.transport.voiceRooms.subscribe((event) => {
      voiceBusRef.current?.emit(event);
    });
    live?.start();
    setResources({ version: ++resourceVersion.current, api, profiles: new RemoteProfileService(api), friends: new RemoteFriendsService(api), secure, ...(live ? { live } : {}) });
    return () => { unsubscribeVoice?.(); live?.dispose(); secure.dispose(); api.dispose(); };
  }, [actor, createApi]);
  if(!resources)return <p role="status">Opening your workspace…</p>;
  // Hide the conversation workspace, while the single call layer stays visible over Voice Rooms.
  const mediaRestriction = groupVoiceBusy || communityVoiceBusy ? 'Leave your Voice Room before starting or answering a private call.' : undefined;
  const content=<div hidden={!active}><ConnectedMessenger key={resources.version} resources={resources} active={active}
    groupVoiceBusy={groupVoiceBusy} onGroupVoiceBusy={setGroupVoiceBusy} communityVoiceBusy={communityVoiceBusy} voiceRealtimeBus={voiceRealtimeBus}
    {...(onOpenVoiceRooms ? { onOpenVoiceRooms } : {})} {...(voiceDockRef ? { voiceDockRef } : {})}/></div>;
  const currentCallUser = auth.user ?? actor;
  return <NotificationSoundProvider key={resources.version} accountId={actor?.id ?? resources.api.actor.id}>
    {resources.live&&currentCallUser?<DirectCallsRuntime key={resources.version} client={resources.live.transport} user={currentCallUser} sessionApi={resources.api}
      mediaRestriction={mediaRestriction} enabled={REAL_ACCOUNT_MESSAGING_CAPABILITIES.directCalls}>{content}</DirectCallsRuntime>:content}
  </NotificationSoundProvider>;
}

function ConnectedMessenger({ resources, onOpenVoiceRooms, active, voiceDockRef, groupVoiceBusy, onGroupVoiceBusy, communityVoiceBusy, voiceRealtimeBus }: {
  resources: Resources; onOpenVoiceRooms?: () => void; active: boolean; voiceDockRef?: (node: HTMLDivElement | null) => void;
  groupVoiceBusy: boolean; onGroupVoiceBusy(busy: boolean): void; communityVoiceBusy: boolean;
  voiceRealtimeBus?: VoiceRealtimeBus | undefined;
}) {
  const auth = useAuth();
  const profile = useCurrentProfile(resources.profiles);
  const friends = useFriends(resources.friends);
  const syncCallbacks = useRef({
    syncUser: auth.syncUser,
    loadProfile: profile.loadProfile,
    refreshFriends: friends.refresh,
    applyFriendProfile: friends.applyProfileUpdate,
  });
  syncCallbacks.current = {
    syncUser: auth.syncUser,
    loadProfile: profile.loadProfile,
    refreshFriends: friends.refresh,
    applyFriendProfile: friends.applyProfileUpdate,
  };
  useEffect(() => {
    if (!profile.profile) return;
    syncCallbacks.current.syncUser?.({
      displayName: profile.profile.displayName,
      avatar: profile.profile.avatar,
      avatarUrl: profile.profile.avatarUrl ?? null,
    });
  }, [profile.profile]);
  useEffect(() => {
    if (!resources.live) return;
    return resources.live.transport.profiles.subscribe((event) => {
      if (event.userId === resources.api.actor.id) {
        void syncCallbacks.current.loadProfile();
        syncCallbacks.current.syncUser?.({
          displayName: event.displayName,
          avatar: event.avatar,
          avatarUrl: event.avatarUrl,
        });
      }
      syncCallbacks.current.applyFriendProfile?.({
        userId: event.userId,
        displayName: event.displayName,
        avatar: event.avatar,
        avatarUrl: event.avatarUrl,
      });
      void syncCallbacks.current.refreshFriends({ quiet: true });
      void resources.live?.refresh().catch(() => {});
    });
  }, [resources]);
  const aiUser = auth.user;
  const aiDemoSession = aiUser?.isDemo ?? null;
  const aiProvider = useMemo(() => createAIProvider(aiDemoSession), [aiDemoSession]);
  const aiConsentScope = useMemo<AISessionConsentScope | null>(() => {
    if (!aiUser || aiUser.isDemo || aiProvider.mode !== 'remote') return null;
    return { userId: aiUser.id, sessionVersion: auth.sessionVersion, provider: 'gemini', purpose: 'assistant', policyVersion: AI_REMOTE_DISCLOSURE.version };
  }, [aiUser, auth.sessionVersion, aiProvider.mode]);
  useEffect(() => {
    if (aiProvider.mode !== 'remote') return;
    let active = true;
    void resources.api.request('/api/auth/csrf').then(result => {
      if (!active || !result || typeof result !== 'object') return;
      const token = (result as { csrfToken?: unknown }).csrfToken;
      if (typeof token !== 'string' || !token.trim() || /[\r\n]/.test(token)) return;
      let meta = document.querySelector<HTMLMetaElement>('meta[name="secubuzz-csrf-token"]');
      if (!meta) { meta = document.createElement('meta'); meta.name = 'secubuzz-csrf-token'; document.head.appendChild(meta); }
      meta.content = token;
    }).catch(() => {});
    return () => { active = false; };
  }, [aiProvider.mode, resources.api]);
  useEffect(() => { void resources.live?.refresh().catch(() => {}); }, [resources.live, friends.snapshot]);
  const [section, setSection] = useState<MessengerSection>('chats');
  const [profileOpen, setProfileOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [groupFocus, setGroupFocus] = useState<string | null>(null);
  const [voiceGroup, setVoiceGroup] = useState<RemoteGroup | null>(null);
  const [groupVoiceOpen, setGroupVoiceOpen] = useState(false);
  const [groupVoiceDock, setGroupVoiceDock] = useState<HTMLDivElement | null>(null);
  const [voiceNotice, setVoiceNotice] = useState('');
  const audio = useNotificationAudio();
  const [groupActivity, setGroupActivity] = useState<GroupActivity | null>(null);
  const showGroupActivity = useCallback((event: GroupActivity) => {
    audio?.notify(event.kind, event.id);
    setGroupActivity(event);
  }, [audio]);
  const onIncomingMessage = useCallback((event: NonNullable<ReturnType<SecureRealtimeWorkspace['getSnapshot']>['incomingMessage']>) => audio?.notify('message', JSON.stringify([event.conversationId, event.id])), [audio]);
  const onIncomingBuzz = useCallback((event: { id: string }) => audio?.notify('buzz', event.id), [audio]);
  const { snapshot, message, dismissMessage } = useRealtimeNotifications(resources.live, resources.api.actor.id, conversationId, active && section === 'chats', onIncomingMessage);
  const calls = useDirectCalls();
  const privateCallBusy = Boolean(calls && (calls.busy || (calls.state.phase !== 'idle' && !isCallFinished(calls.state))));
  const groupJoinRestriction = privateCallBusy ? 'Finish your private call before joining a Voice Room.'
    : communityVoiceBusy ? 'Leave the community Voice Room before joining a group Voice Room.' : undefined;
  const incomingCall = calls?.signalStatus === 'connected' && !calls.busy && calls.state.phase === 'ringing' &&
    calls.state.call.direction === 'incoming' && calls.state.call.source === 'transport' ? calls.state.call.kind : null;
  useBrowserTabNotifications(snapshot.unread, incomingCall);
  const sendBuzz = useCallback((cid: string) => resources.live!.buzz(cid), [resources.live]);
  const buzz = useConversationBuzz(snapshot.buzz, active && section === 'chats', resources.live ? sendBuzz : undefined, true, onIncomingBuzz);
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
  const accountLabel = account ? `${account.displayName} \u00b7 @${account.username}` : '';
  return <main className="app-shell real-workspace-shell" data-afterlife>
    <AfterlifeScene variant="app" />
    <div className="messenger-app messenger-app--rail real-messenger" data-buzz-active={Boolean(buzz.effectConversation)}>
      <div className="messenger-window-chrome">
        <div className="al3-window-chrome-copy">
          <span className="al3-titlebar-brand">SecuBuzz</span>
          <span className="al3-titlebar-sub">Ambient</span>
        </div>
        {auth.error && <p role="alert" className="al3-titlebar-alert">{auth.error.message}</p>}
        {voiceNotice && <p role="status" className="al3-titlebar-alert">{voiceNotice}</p>}
        <span className="al3-window-chrome-status">Signed in</span>
      </div>
      <MainNavigation activeSection={section} onSelect={selectSection} mode="remote"
        profile={profile.profile} profileLoading={profile.isLoading} onOpenProfile={() => setProfileOpen(true)}
        pendingRequestCount={friends.snapshot.incomingRequests.length}
        profileActions={<NotificationSoundToggle />} />
      <section id="chats" className="messenger-chat-section real-chat-section" hidden={section !== 'chats'} aria-labelledby="real-chats-title">
        <SecureConversationPanel session={resources.secure} live={resources.live} active={active && section === 'chats'} selectedId={conversationId} onSelect={setConversationId} displayName={account?.displayName ?? ''}
          onOpenVoiceRooms={onOpenVoiceRooms ? () => {
            if (groupVoiceBusy || privateCallBusy) {
              setVoiceNotice(groupVoiceBusy ? 'Leave your group Voice Room before opening community rooms.' : 'Finish your private call before opening community rooms.');
              return;
            }
            setVoiceNotice(''); onOpenVoiceRooms();
          } : undefined} onOpenFriends={() => selectSection('friends')}
          onNewConversation={() => selectSection('friends')} buzzController={buzz} />
      </section>
      <section id="friends" className="messenger-friends-section" hidden={section !== 'friends'} aria-labelledby="friends-page-title">
        <FriendsPage controller={friends} currentUser={account} canMessage={() => true}
          onMessage={async user => { const conversation = await resources.secure.api.createDirect(user.id); await resources.live?.refresh(); setConversationId(conversation.id); selectSection('chats'); }} loadPublicProfile={loadPublicProfile} />
      </section>
      <section id="groups" className="messenger-groups-section" hidden={section !== 'groups'} aria-labelledby="groups-page-title">
        <GroupsPage api={resources.api} secure={resources.secure} currentUserId={auth.user?.id ?? ''}
          displayName={account?.displayName ?? ''} active={active && section === 'groups'} focusGroupId={groupFocus} onActivity={showGroupActivity}
          onOpenVoiceRooms={group => { setVoiceNotice(''); setVoiceGroup(group); setGroupVoiceOpen(true); }}
          onOpenFiles={() => selectSection('files')} />
      </section>
      <section id="files" className="messenger-files-section" hidden={section !== 'files'} aria-labelledby="files-page-title">
        <FileManagementCenter session={resources.secure} api={resources.api} active={section === 'files'}
          onOpenConversation={conversationId => { setConversationId(conversationId); selectSection('chats'); }}
          onOpenGroup={groupId => { setGroupFocus(groupId); selectSection('groups'); }} />
      </section>
      <AIHub active={section === 'ai'} provider={aiProvider} conversationId={conversationId ?? ''}
        entry={null} onReviewDraft={() => {}} consentScope={aiConsentScope} />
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
      {voiceDockRef && <div className="real-voice-dock" ref={voiceDockRef} />}
      {voiceGroup && <div className="group-voice-dock" ref={setGroupVoiceDock} />}
      <footer className="real-account-footer">
        <span className="real-account-identity" title={accountLabel}>{accountLabel}</span>
        {auth.error && <p role="alert">{auth.error.message}</p>}
        <Button size="sm" variant="ghost" className="real-account-signout" aria-label="Sign out" title="Sign out"
          leadingIcon={<LogOut size={18} aria-hidden="true" />} loading={auth.pending === 'logout'} disabled={Boolean(auth.pending)} onClick={() => void auth.logout()} />
      </footer>
    </div>
    {voiceGroup && <GroupVoiceRoom api={resources.api} group={voiceGroup} open={groupVoiceOpen} onOpenChange={setGroupVoiceOpen}
      onMediaBusy={onGroupVoiceBusy} dock={groupVoiceDock} joinRestriction={groupJoinRestriction} realtimeBus={voiceRealtimeBus} />}
    {groupActivity ? <ActivityToast id={groupActivity.id} kind={groupActivity.kind}
      text={groupActivity.kind === 'buzz' ? `${groupActivity.name} buzzed ${groupActivity.groupName}` : `New message in ${groupActivity.groupName} from ${groupActivity.name}`}
      onDismiss={() => setGroupActivity(null)} onOpen={() => { setGroupFocus(groupActivity.groupId); selectSection('groups'); }} />
      : buzz.notice ? <ActivityToast id={buzz.notice} text={buzz.notice} kind="buzz" onDismiss={buzz.dismiss} />
      : message && <ActivityToast id={JSON.stringify([message.conversationId, message.id])} text={`New message from ${message.senderName}`} kind="message" onDismiss={dismissMessage}
        {...(active ? { onOpen: () => { setConversationId(message.conversationId); selectSection('chats'); } } : {})} />}
    <ProfileDialog mode="remote" open={profileOpen} onOpenChange={setProfileOpen} profile={profile.profile}
      isLoading={profile.isLoading} isSaving={profile.isSaving} error={profile.error} fieldErrors={profile.fieldErrors}
      onRetry={() => void profile.loadProfile()} onSave={profile.updateProfile}
      onUploadAvatar={profile.uploadAvatar} onRemoveAvatar={profile.removeAvatar} onLogout={auth.logout}
      isLoggingOut={auth.pending === 'logout'} logoutError={auth.error?.message ?? null} />
  </main>;
}
