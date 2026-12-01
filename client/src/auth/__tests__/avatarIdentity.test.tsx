import type { ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../AuthProvider';
import { copyAuthUser, type AuthUser } from '../authModel';
import type { AuthService } from '../authService';

const actor: AuthUser = { id: 'alice', username: 'alice', displayName: 'Alice', avatar: 'initials', isDemo: false,
  avatarUrl: '/api/users/alice/avatar?v=old' };

test('public account copies retain the confirmed avatar URL without private fields', () => {
  const copied = copyAuthUser({ ...actor, password: 'excluded' } as AuthUser);
  expect(copied.avatarUrl).toBe(actor.avatarUrl);
  expect(copied).not.toHaveProperty('password');
});

test('restore, upload synchronization, removal and re-login keep one account identity without restarting its session', async () => {
  let stored = actor;
  const service: AuthService = { mode: 'api', async getCurrentUser() { return stored; }, async login() { return { user: stored }; },
    async register() { throw new Error('unused'); }, async logout() {} };
  const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider service={service}>{children}</AuthProvider>;
  const { result, unmount } = renderHook(useAuth, { wrapper });
  await waitFor(() => expect(result.current.status).toBe('authenticated'));
  expect(result.current.user?.avatarUrl).toBe(actor.avatarUrl);
  const session = result.current.sessionVersion;
  const next = '/api/users/alice/avatar?v=new';
  act(() => result.current.syncUser?.({ avatarUrl: next }));
  expect(result.current.user?.avatarUrl).toBe(next);
  expect(result.current.sessionVersion).toBe(session);
  act(() => result.current.syncUser?.({ avatarUrl: null }));
  expect(result.current.user?.avatarUrl).toBeFalsy();
  expect(result.current.sessionVersion).toBe(session);
  stored = { ...actor, avatarUrl: next };
  await act(async () => { await result.current.logout(); await result.current.login({ identifier: 'alice', password: 'synthetic-test-password' }); });
  expect(result.current.user?.avatarUrl).toBe(next);
  unmount();
  const restored = renderHook(useAuth, { wrapper });
  await waitFor(() => expect(restored.result.current.status).toBe('authenticated'));
  expect(restored.result.current.user?.avatarUrl).toBe(next);
});
