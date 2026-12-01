import { RemoteProfileService } from '../remoteProfileService';
import { ApiError, type SessionApi } from '@/api/sessionApi';

const profile = { id: 'alice-id', username: 'alice', displayName: 'Alice', avatar: 'cat', isDemo: false, statusMessage: '', presencePreference: 'away' };
function setup() {
  const request = jest.fn(); const api: SessionApi = { actor: profile, request, dispose: jest.fn() };
  return { request, service: new RemoteProfileService(api) };
}
test('loads own private preferences, sends only allowed updates and publishes confirmed server fields', async () => {
  const { service, request } = setup(); request.mockResolvedValueOnce({ profile }).mockResolvedValueOnce({ profile: { ...profile, displayName: 'Alice Edited', avatar: 'star' } });
  expect(await service.getCurrentProfile()).toEqual(profile); const listener = jest.fn(); service.subscribeToProfileChanges(listener);
  expect(await service.updateProfile({ displayName: ' Alice Edited ', avatar: 'star' })).toMatchObject({ displayName: 'Alice Edited', avatar: 'star' });
  expect(request.mock.calls[1]).toEqual(['/api/users/me', { method: 'PATCH', body: { displayName: 'Alice Edited', avatar: 'star' } }]);
  expect(listener).toHaveBeenCalledTimes(1);
});
test('failed save preserves the confirmed profile and never notifies subscribers', async () => {
  const { service, request } = setup(); request.mockResolvedValueOnce({ profile }).mockRejectedValueOnce(new ApiError('unavailable'));
  await service.getCurrentProfile(); const listener = jest.fn(); service.subscribeToProfileChanges(listener);
  await expect(service.updateProfile({ statusMessage: 'Draft' })).rejects.toMatchObject({ code: 'unavailable' }); expect(listener).not.toHaveBeenCalled();
});
test('maps only editable server validation fields to safe field errors', async () => {
  const { service, request } = setup(); request.mockResolvedValueOnce({ profile }).mockRejectedValueOnce(new ApiError('validation', ['statusMessage', 'password']));
  await service.getCurrentProfile(); await expect(service.updateProfile({ statusMessage: 'Draft' })).rejects.toMatchObject({ fieldErrors: { statusMessage: 'Check this field and try again.' } });
});
test.each([{ ...profile, id: 'bob-id' }, { ...profile, isDemo: true }, { ...profile, presencePreference: 'online' }, { ...profile, avatar: 'https://example.test' }])(
  'rejects malformed or wrong-actor profiles', async value => {
    const { service, request } = setup(); request.mockResolvedValue({ profile: value }); await expect(service.getCurrentProfile()).rejects.toMatchObject({ code: 'invalid_response' });
  });
test('rejects immutable fields and invalid edits without sending a write', async () => {
  const { service, request } = setup(); request.mockResolvedValue({ profile });
  await expect(service.updateProfile({ id: 'bob-id' } as never)).rejects.toMatchObject({ code: 'unsupported_update' });
  await expect(service.updateProfile({ displayName: '' })).rejects.toMatchObject({ fieldErrors: { displayName: 'Display name is required.' } });
  expect(request).toHaveBeenCalledTimes(1);
});
test('uploads and removes user avatar while preserving previous avatar and skipping listeners on failure', async () => {
  const request = jest.fn();
  const binary = jest.fn();
  const api: SessionApi = { actor: profile, request, binary, dispose: jest.fn() };
  const service = new RemoteProfileService(api);
  request.mockResolvedValueOnce({ profile: { ...profile, avatarUrl: '/api/users/alice-id/avatar?v=old' } });
  await service.getCurrentProfile();
  const listener = jest.fn();
  service.subscribeToProfileChanges(listener);

  const file = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', { type: 'image/png' });
  binary.mockResolvedValueOnce({ profile: { ...profile, avatarUrl: '/api/users/alice-id/avatar?v=new' } });
  const updated = await service.uploadAvatar(file);
  expect(updated.avatarUrl).toBe('/api/users/alice-id/avatar?v=new');
  expect(binary).toHaveBeenCalledWith('/api/users/me/avatar', { method: 'POST', body: file });
  expect(listener).toHaveBeenCalledTimes(1);

  binary.mockRejectedValueOnce(new ApiError('unavailable'));
  await expect(service.uploadAvatar(file)).rejects.toMatchObject({ code: 'unavailable' });
  expect((await (async () => updated)()).avatarUrl).toBe('/api/users/alice-id/avatar?v=new');
  expect(listener).toHaveBeenCalledTimes(1);

  request.mockResolvedValueOnce({ profile });
  const cleared = await service.removeAvatar();
  expect(cleared.avatarUrl).toBeUndefined();
  expect(listener).toHaveBeenCalledTimes(2);
});

test('accepts uppercase/parameterized image MIME types and filename extensions when browser File.type is empty', async () => {
  const request = jest.fn();
  const binary = jest.fn();
  const api: SessionApi = { actor: profile, request, binary, dispose: jest.fn() };
  const service = new RemoteProfileService(api);

  const emptyMimeJpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], 'photo.JPG', { type: '' });
  binary.mockResolvedValueOnce({ profile: { ...profile, avatarUrl: '/api/users/alice-id/avatar?v=jpg1' } });
  const res1 = await service.uploadAvatar(emptyMimeJpg);
  expect(res1.avatarUrl).toBe('/api/users/alice-id/avatar?v=jpg1');

  const paramMimePng = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'photo.png', { type: 'IMAGE/PNG; charset=binary' });
  binary.mockResolvedValueOnce({ profile: { ...profile, avatarUrl: '/api/users/alice-id/avatar?v=png2' } });
  const res2 = await service.uploadAvatar(paramMimePng);
  expect(res2.avatarUrl).toBe('/api/users/alice-id/avatar?v=png2');
});
