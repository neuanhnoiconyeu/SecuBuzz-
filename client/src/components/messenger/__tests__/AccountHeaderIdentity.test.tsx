import { fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import postcss from 'postcss';
import { MainNavigation } from '../MainNavigation';
import { VoiceRoomsWorkspace } from '@/components/voice/VoiceRoomsWorkspace';
import { useLiveVoiceRoom } from '@/voice/useLiveVoiceRoom';
import type { PersistentVoiceSession } from '@/voice/usePersistentVoiceSession';
import { voiceService, voiceUser } from '@/test-support/liveVoiceFixture';
import { VOICE_ROOMS } from '@/voice/voiceRooms';

const user = { ...voiceUser, displayName: 'bondao', avatarUrl: '/api/users/real-user/avatar?v=photo' };
const profile = { ...user, statusMessage: '', presencePreference: 'available' as const };

test('Voice Room identity keeps its avatar and full accessible name, without changing account navigation', () => {
  const onClose = jest.fn(), onLogout = jest.fn(async () => true), service = voiceService([]);
  function View() {
    const voice = useLiveVoiceRoom(service, user);
    const session = { api: null, catalog: { rooms: VOICE_ROOMS }, presence: { snapshot: { status: 'unavailable', rooms: {} } },
      voice, selectedRoomId: 'lounge', profileDirectory: {}, chatOpen: false, deletedNotice: null } as unknown as PersistentVoiceSession;
    return <VoiceRoomsWorkspace user={user} session={session} onClose={onClose} onLogout={onLogout} isLoggingOut={false} logoutError={null} />;
  }
  render(<View />);
  const nav = screen.getByRole('navigation', { name: 'Voice room navigation' });
  const identity = nav.querySelector('.voice-workspace-user')!;
  expect(identity).toHaveAttribute('title', 'bondao');
  expect(identity.querySelector('.voice-workspace-user-name')).toHaveTextContent('bondao');
  expect(within(nav).getByRole('img', { name: 'bondao' })).toHaveClass('ui-avatar--sm');
  expect(identity.querySelector('img')).toHaveAttribute('src', user.avatarUrl);
  fireEvent.click(within(nav).getByRole('button', { name: 'Back to account' }));
  fireEvent.click(within(nav).getByRole('button', { name: 'Sign Out' }));
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onLogout).toHaveBeenCalledTimes(1);
});

test('Messenger profile remains a keyboard-focusable button with the full account name and existing activation', () => {
  const onOpenProfile = jest.fn(), name = 'bondao'.repeat(20);
  render(<MainNavigation activeSection="chats" onSelect={() => {}} profile={{ ...profile, displayName: name }} mode="remote" onOpenProfile={onOpenProfile} />);
  const button = screen.getByRole('button', { name: `Open profile for ${name}; Available saved preference` });
  button.focus();
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute('aria-haspopup', 'dialog');
  fireEvent.click(button, { detail: 0 });
  expect(onOpenProfile).toHaveBeenCalledTimes(1);
  expect(screen.getByText(name)).toHaveClass('navigation-profile-name');
});

test('identity alignment and truncation rules preserve header typography and avatar sizing', () => {
  const declarations = (file: string, selector: string) => {
    const result: Record<string, string> = {};
    postcss.parse(readFileSync(path.join(process.cwd(), file), 'utf8')).walkRules(rule => {
      if (rule.selector === selector && rule.parent?.type === 'root') rule.walkDecls(decl => { result[decl.prop] = decl.value; });
    });
    return result;
  };
  expect(declarations('src/styles/voice-rooms.css', '.voice-workspace-user')).toMatchObject({ display: 'inline-flex', 'align-items': 'center', gap: '.5rem', 'font-size': '.75rem' });
  expect(declarations('src/styles/voice-rooms.css', '.voice-workspace-user-name')).toMatchObject({ 'min-width': '0', overflow: 'hidden', 'text-overflow': 'ellipsis' });
  expect(declarations('src/app/globals.css', '.navigation-profile-button')).toMatchObject({ display: 'inline-flex', 'align-items': 'center', gap: '0.65rem' });
  expect(declarations('src/app/globals.css', '.navigation-profile-avatar .ui-avatar')).toMatchObject({ width: '2.25rem', height: '2.25rem' });
});
