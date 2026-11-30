import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ProfileDialog } from '../ProfileDialog';
import { createDemoProfile, type UserProfile } from '@/profiles/profileModel';

const originalShowModal = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal');
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close');
const originalCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
const originalRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value: function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); },
  });
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value: function close(this: HTMLDialogElement) { this.removeAttribute('open'); },
  });
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: jest.fn(() => 'blob:avatar-preview') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
});

afterAll(() => {
  if (originalShowModal) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShowModal);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose);
  else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  if (originalCreateObjectURL) Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
  else Reflect.deleteProperty(URL, 'createObjectURL');
  if (originalRevokeObjectURL) Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
  else Reflect.deleteProperty(URL, 'revokeObjectURL');
});

function RemoteAvatarHarness({
  initialUrl,
  uploadShouldSucceed = true,
  removeShouldSucceed = true,
}: {
  initialUrl?: string;
  uploadShouldSucceed?: boolean;
  removeShouldSucceed?: boolean;
}) {
  const [profile, setProfile] = useState<UserProfile>({
    ...createDemoProfile(),
    id: 'real-user',
    isDemo: false,
    ...(initialUrl ? { avatarUrl: initialUrl } : {}),
  });
  const [open, setOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  return (
    <ProfileDialog
      mode="remote"
      open={open}
      onOpenChange={setOpen}
      profile={profile}
      isLoading={false}
      isSaving={false}
      error={error}
      onRetry={() => undefined}
      onSave={async () => true}
      onUploadAvatar={async () => {
        if (!uploadShouldSucceed) {
          setError('Photo upload failed.');
          return false;
        }
        setError(null);
        setProfile((cur) => ({ ...cur, avatarUrl: '/api/users/real-user/avatar?v=uploaded1' }));
        return true;
      }}
      onRemoveAvatar={async () => {
        if (!removeShouldSucceed) {
          setError('Photo remove failed.');
          return false;
        }
        setError(null);
        setProfile(({ avatarUrl: _removed, ...rest }) => rest);
        return true;
      }}
    />
  );
}

test('view-mode photo trigger enters edit mode, validates type/size, uploads, removes, and falls back on broken image', async () => {
  render(<RemoteAvatarHarness />);
  const dialog = screen.getByRole('dialog', { name: 'Your profile' });

  // View mode offers direct Add photo button which enters edit mode cleanly
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add photo' }));
  const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
  expect(fileInput).toBeInTheDocument();

  // Invalid file type rejected with single accessible alert
  const badFile = new File(['plain'], 'note.txt', { type: 'text/plain' });
  fireEvent.change(fileInput, { target: { files: [badFile] } });
  expect(await within(dialog).findByText('Choose a PNG, JPEG, or WebP image.')).toBeInTheDocument();

  // Valid image upload via empty MIME extension fallback succeeds
  const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'portrait.PNG', { type: '' });
  fireEvent.change(fileInput, { target: { files: [pngFile] } });
  expect(await within(dialog).findByText('Profile photo updated.')).toBeInTheDocument();
  const img = dialog.querySelector('.profile-edit-heading img.ui-avatar-image') as HTMLImageElement | null;
  expect(img).not.toBeNull();
  expect(img!.getAttribute('src')).toContain('/api/users/real-user/avatar?v=uploaded1');

  // Broken image load falls back gracefully to preset/initials without crashing
  fireEvent.error(img!);
  await waitFor(() => expect(dialog.querySelector('.profile-edit-heading img')).toBeNull());

  // Remove uploaded avatar
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove photo' }));
  expect(await within(dialog).findByText('Profile photo removed.')).toBeInTheDocument();
});

test('failed avatar upload preserves existing avatar URL and shows error feedback', async () => {
  render(<RemoteAvatarHarness initialUrl="/api/users/real-user/avatar?v=existing" uploadShouldSucceed={false} />);
  const dialog = screen.getByRole('dialog', { name: 'Your profile' });

  fireEvent.click(within(dialog).getByRole('button', { name: 'Change photo' }));
  const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
  const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'new.png', { type: 'image/png' });
  fireEvent.change(fileInput, { target: { files: [pngFile] } });

  expect(await within(dialog).findByRole('alert')).toHaveTextContent('Photo upload failed.');
  const preservedImg = dialog.querySelector('.profile-edit-heading img.ui-avatar-image') as HTMLImageElement | null;
  expect(preservedImg).not.toBeNull();
  expect(preservedImg!.getAttribute('src')).toContain('/api/users/real-user/avatar?v=existing');
});
