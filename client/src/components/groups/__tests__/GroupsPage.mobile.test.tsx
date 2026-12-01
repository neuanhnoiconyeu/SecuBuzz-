import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { RemoteGroupsService } from '@/groups/remoteGroupsService';
import type { RemoteGroup } from '@/groups/groupModel';
import type { SecureMessagingSession } from '@/security/e2ee/session';
import type { SessionApi } from '@/api/sessionApi';
import { GroupsPage } from '../GroupsPage';
import type { GroupChat } from '../GroupChat';
import type { ComponentProps } from 'react';

jest.mock('../GroupChat', () => ({ GroupChat: ({ onBack, backButtonRef }: ComponentProps<typeof GroupChat>) =>
  <div data-testid="group-chat"><button ref={backButtonRef} onClick={onBack}>Back to groups</button></div> }));
jest.mock('../GroupVoiceRoom', () => ({ GroupVoiceRoom: () => null, groupVoiceRoomsEnabled: () => false }));

jest.mock('@/groups/remoteGroupsService', () => ({ RemoteGroupsService: jest.fn() }));

const mockService = {
  featureStatus: jest.fn(async () => ({ groupApi: true, groupMessaging: true })),
  list: jest.fn(async () => ({ items: [
    { id: 'group-1', name: 'Ops Group', description: null, historyPolicy: 'all', membershipRevision: 1, archived: false,
      createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', memberCount: 3, role: 'owner' } as RemoteGroup,
    { id: 'group-2', name: 'Second Group', description: null, historyPolicy: 'all', membershipRevision: 1, archived: false,
      createdAt: '2026-11-30T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', memberCount: 2, role: 'member' } as RemoteGroup,
  ] })),
  ownInvitations: jest.fn(async () => ({ items: [] })),
  members: jest.fn(async () => ({ items: [] })),
  groupInvitations: jest.fn(async () => ({ items: [] })),
};
(RemoteGroupsService as unknown as jest.Mock).mockImplementation(() => mockService);

const savedMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
const mediaState = { matches: true };
beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: jest.fn((query: string) => ({
      matches: mediaState.matches && query.includes('max-width: 760px'),
      media: query, onchange: null,
      addListener: jest.fn(), removeListener: jest.fn(), addEventListener: jest.fn(), removeEventListener: jest.fn(), dispatchEvent: jest.fn(),
    })),
  });
});
afterAll(() => {
  if (savedMatchMedia) Object.defineProperty(window, 'matchMedia', savedMatchMedia);
  else Reflect.deleteProperty(window, 'matchMedia');
});
beforeEach(() => { mediaState.matches = true; jest.clearAllMocks(); });
afterEach(() => cleanup());

const props = {
  api: {} as SessionApi,
  secure: {} as SecureMessagingSession,
  currentUserId: 'user-1',
  displayName: 'You',
};

const layoutOf = () => document.querySelector('div[data-mobile-view]') as HTMLElement;

test('on mobile the group list shows first even when a group is auto-selected', async () => {
  render(<GroupsPage {...props} active />);
  await screen.findByRole('button', { name: /Ops Group/ });
  expect(layoutOf()).toHaveAttribute('data-mobile-view', 'list');
  expect(screen.getByRole('button', { name: 'Back to groups' })).toBeInTheDocument();
});

test('selecting a group opens the detail view and back returns focus to the list selection', async () => {
  render(<GroupsPage {...props} active />);
  const second = await screen.findByRole('button', { name: /Second Group/ });
  fireEvent.click(second);
  const layout = layoutOf();
  expect(await screen.findByTestId('group-chat')).toBeInTheDocument();
  expect(layout).toHaveAttribute('data-mobile-view', 'detail');
  expect(within(layout).getByRole('button', { name: 'Back to groups' })).toHaveFocus();
  fireEvent.click(screen.getByRole('button', { name: 'Back to groups' }));
  expect(layout).toHaveAttribute('data-mobile-view', 'list');
  expect(screen.getByRole('button', { name: /Second Group/ })).toHaveFocus();
});

test('on desktop widths the back control never claims focus', async () => {
  mediaState.matches = false;
  render(<GroupsPage {...props} active />);
  const second = await screen.findByRole('button', { name: /Second Group/ });
  fireEvent.click(second);
  await screen.findByTestId('group-chat');
  expect(screen.getByRole('button', { name: 'Back to groups' })).not.toHaveFocus();
});
