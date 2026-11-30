import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { FriendsPage } from '../FriendsPage';
import { useFriends } from '@/hooks/useFriends';
import { LocalDemoFriendsService } from '@/friends/friendsService';

test('confirmed profile events update the friend row and an open public profile, including photo removal', async () => {
  const show = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
  const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.setAttribute('open', ''); } });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.removeAttribute('open'); } });
  const service = new LocalDemoFriendsService(), original = await service.getSnapshot();
  const friend = { ...original.friends[0]!, avatarUrl: '/api/users/friend/avatar?v=old' };
  jest.spyOn(service, 'getSnapshot').mockResolvedValue({ ...original, friends: [friend] });
  function View() {
    const controller = useFriends(service);
    const update = (avatarUrl: string | null) => controller.applyProfileUpdate?.({ userId: friend.id, displayName: friend.displayName, avatar: friend.avatar, avatarUrl });
    return <>
      <button onClick={() => update('/api/users/friend/avatar?v=new')}>Receive new photo</button>
      <button onClick={() => update(null)}>Receive photo removal</button>
      <FriendsPage controller={controller} currentUser={null} canMessage={() => true} onMessage={async () => {}} />
    </>;
  }
  const { container, unmount } = render(<View />);
  try {
    const list = await screen.findByRole('list', { name: 'Your friends' });
    fireEvent.click(within(list).getByRole('button', { name: `View profile for ${friend.displayName}` }));
    const dialog = screen.getByRole('dialog', { name: 'Public profile' });
    expect(dialog.querySelector('img')).toHaveAttribute('src', '/api/users/friend/avatar?v=old');
    fireEvent.click(screen.getByRole('button', { name: 'Receive new photo' }));
    await waitFor(() => expect(dialog.querySelector('img')).toHaveAttribute('src', '/api/users/friend/avatar?v=new'));
    expect(list.querySelector('img')).toHaveAttribute('src', '/api/users/friend/avatar?v=new');
    fireEvent.click(screen.getByRole('button', { name: 'Receive photo removal' }));
    expect(container.querySelectorAll('img')).toHaveLength(0);
  } finally {
    unmount();
    jest.restoreAllMocks();
    if (show) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', show); else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    if (close) Object.defineProperty(HTMLDialogElement.prototype, 'close', close); else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  }
});
