import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { RemoteGroupsService } from '@/groups/remoteGroupsService';
import type { RemoteGroup } from '@/groups/groupModel';
import type { SecureMessagingSession } from '@/security/e2ee/session';
import type { SessionApi } from '@/api/sessionApi';
import type { GroupChat } from '../GroupChat';
import { GroupsPage } from '../GroupsPage';

jest.mock('../GroupChat', () => ({ GroupChat: ({ actions }: ComponentProps<typeof GroupChat>) =>
  <div data-testid="group-chat">{actions}</div> }));
jest.mock('@/groups/remoteGroupsService', () => ({ RemoteGroupsService: jest.fn() }));

const group = (id: string, name: string, archived: boolean): RemoteGroup => ({
  id, name, description: null, historyPolicy: 'all', membershipRevision: 1, archived,
  createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', memberCount: 3, role: 'owner',
});
const activeGroup = group('11111111-1111-4111-8111-111111111111', 'Active Group', false);
const archivedGroup = group('22222222-2222-4222-8222-222222222222', 'Archived Group', true);
const mockService = {
  featureStatus: jest.fn(async () => ({ groupApi: true, groupMessaging: true })),
  list: jest.fn(async () => ({ items: [activeGroup, archivedGroup] })),
  ownInvitations: jest.fn(async () => ({ items: [] })),
  members: jest.fn(async () => ({ items: [] })),
  groupInvitations: jest.fn(async () => ({ items: [] })),
};
(RemoteGroupsService as unknown as jest.Mock).mockImplementation(() => mockService);

const props = { api: {} as SessionApi, secure: {} as SecureMessagingSession, currentUserId: 'viewer', displayName: 'You' };
beforeEach(() => {
  process.env.NEXT_PUBLIC_LIVEKIT_ENABLED = 'true';
  process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED = 'true';
});
afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  delete process.env.NEXT_PUBLIC_LIVEKIT_ENABLED;
  delete process.env.NEXT_PUBLIC_VOICE_ROOMS_ENABLED;
});

test('the Voice Rooms header action opens the selected group and archived groups have no entry point', async () => {
  const openRooms = jest.fn();
  render(<GroupsPage {...props} onOpenVoiceRooms={openRooms} />);
  expect(openRooms).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: 'Voice Rooms' }));
  expect(openRooms).toHaveBeenCalledWith(activeGroup);
  fireEvent.click(screen.getByRole('button', { name: /Archived Group/ }));
  expect(await screen.findByText(/archived\. Encrypted group chat is unavailable/i)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Voice Rooms' })).not.toBeInTheDocument();
});

test('Group Info starts closed and restores focus to the header when dismissed', async () => {
  render(<GroupsPage {...props} />);
  const trigger = await screen.findByRole('button', { name: 'Group Info' });
  expect(trigger).toHaveAttribute('aria-expanded', 'false');
  fireEvent.click(trigger);
  expect(screen.getByRole('complementary', { name: 'Group Info' })).toBeInTheDocument();
  const close = screen.getByRole('button', { name: 'Close Group Info' });
  expect(close).toHaveFocus();
  fireEvent.click(close);
  expect(trigger).toHaveFocus();
});
