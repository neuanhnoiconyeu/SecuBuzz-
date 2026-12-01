import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import type { SessionApi } from '@/api/sessionApi';
import { VoiceRoomsSidebar } from '@/components/voice/VoiceRoomsSidebar';
import { VoiceRoomPanel } from '@/components/voice/VoiceRoomPanel';
import { deferred, TestVoiceRoom, voiceService, voiceUser } from '@/test-support/liveVoiceFixture';
import { useLiveVoiceRoom } from '../useLiveVoiceRoom';
import { useRoomPresence } from '../useRoomPresence';
import { createVoiceRealtimeBus, parseVoiceRoomPresenceSnapshot } from '../voiceChatTypes';

const rooms = [{ id: 'lounge', name: 'Lounge', description: '', ownerId: null, ownerName: null }];
const snapshot = (count: number, sequence: number) => ({ status: 'available' as const,
  rooms: { lounge: { count, participants: Array.from({ length: count }, (_, i) => ({ id: `user-${i}`, userId: `user-${i}`, displayName: `Member ${i}`, avatar: 'initials' as const, avatarUrl: null as string | null })) } },
  version: { epoch: '11111111-1111-4111-8111-111111111111', sequence } });
const apiFor = (request: SessionApi['request']): SessionApi => ({ actor: voiceUser, request: jest.fn(request), dispose() {} });

afterEach(() => { jest.useRealTimers(); });

test.each([0, 2])('authoritative pre-join count %i and expandable account previews do not connect to LiveKit', (count) => {
  const sdk = new TestVoiceRoom();
  const service = voiceService([sdk]);
  const presence = snapshot(count, 1);
  if (count) presence.rooms.lounge.participants[0]!.avatarUrl = '/api/users/user-0/avatar?v=123abc';
  function View() {
    const live = useLiveVoiceRoom(service, voiceUser);
    return <>
      <VoiceRoomsSidebar rooms={rooms} selectedRoomId="lounge" joinedRoomId={null} live={live} presence={presence} onSelect={() => {}} onLeave={() => {}} />
      <VoiceRoomPanel room={rooms[0]!} controller={live} user={voiceUser} presence={presence} onBack={() => {}} />
    </>;
  }
  render(<View />);
  expect(screen.getByRole('button', { name: `Lounge, ${count} participants` })).toBeInTheDocument();
  expect(screen.getByLabelText(`${count} participants in room`)).toHaveTextContent(String(count));
  if (count) {
    expect(within(screen.getByRole('list', { name: 'Lounge participants' })).getByText('Member 0')).toBeVisible();
    expect(within(screen.getByRole('list', { name: 'Active participants in Lounge' })).getByText('Member 1')).toBeVisible();
    expect(document.querySelector('img[src="/api/users/user-0/avatar?v=123abc"]')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide participants in Lounge' }));
    expect(screen.queryByRole('list', { name: 'Lounge participants' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show participants in Lounge' }));
    expect(screen.getByRole('list', { name: 'Lounge participants' })).toBeVisible();
  }
  expect(sdk.connect).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: 'Join room' })).toBeEnabled();
});

test('an absent room entry is unavailable in sidebar and selected room, rather than an invented zero', () => {
  const service = voiceService([]);
  function View() {
    const live = useLiveVoiceRoom(service, voiceUser);
    const presence = { status: 'available' as const, rooms: {} };
    return <>
      <VoiceRoomsSidebar rooms={rooms} selectedRoomId="lounge" joinedRoomId={null} live={live} presence={presence} onSelect={() => {}} onLeave={() => {}} />
      <VoiceRoomPanel room={rooms[0]!} controller={live} user={voiceUser} presence={presence} onBack={() => {}} />
    </>;
  }
  render(<View />);
  expect(screen.getByRole('button', { name: 'Lounge, participant count unavailable' })).toBeInTheDocument();
  expect(screen.getByLabelText('Participant count unavailable')).toHaveTextContent('Unavailable');
});

test('malformed count/participant data never becomes a confirmed empty room', () => {
  expect(parseVoiceRoomPresenceSnapshot({ status: 'available', rooms: { lounge: { count: 4, participants: [] } } })).toEqual({ status: 'unavailable', rooms: {} });
  expect(parseVoiceRoomPresenceSnapshot({ ...snapshot(1, 1), version: { epoch: 'bad-epoch', sequence: -1 } })).toEqual({ status: 'unavailable', rooms: {} });
  const duplicate = snapshot(2, 1);
  duplicate.rooms.lounge.participants[1] = duplicate.rooms.lounge.participants[0]!;
  expect(parseVoiceRoomPresenceSnapshot(duplicate)).toEqual({ status: 'unavailable', rooms: {} });
});

test('reconnecting media does not turn cached participant tiles into an authoritative count', async () => {
  const sdk = new TestVoiceRoom(), service = voiceService([sdk]);
  function View() {
    const live = useLiveVoiceRoom(service, voiceUser);
    return <>
      <button onClick={() => void live.join('lounge')}>Connect test fixture</button>
      <VoiceRoomsSidebar rooms={rooms} selectedRoomId="lounge" joinedRoomId={live.joinedRoomId} live={live} presence={{ status: 'unavailable', rooms: {} }} onSelect={() => {}} onLeave={() => {}} />
      <VoiceRoomPanel room={rooms[0]!} controller={live} user={voiceUser} presence={{ status: 'unavailable', rooms: {} }} onBack={() => {}} />
    </>;
  }
  render(<View />);
  fireEvent.click(screen.getByRole('button', { name: 'Connect test fixture' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Lounge, 1 participant' })).toBeInTheDocument());
  act(() => sdk.changeState('reconnecting'));
  expect(screen.getByRole('button', { name: 'Lounge, participant count unavailable' })).toBeInTheDocument();
  expect(screen.getByLabelText('Participant count unavailable')).toHaveTextContent('Unavailable');
});

test('out-of-order realtime snapshots cannot roll back pre-join occupancy', async () => {
  const bus = createVoiceRealtimeBus();
  const api = apiFor(async () => snapshot(0, 1));
  const { result } = renderHook(() => useRoomPresence({ api, rooms, joinedRoomId: null, voiceStatus: 'idle', realtimeBus: bus }));
  await waitFor(() => expect(result.current.snapshot.rooms.lounge?.count).toBe(0));
  act(() => bus.emit({ type: 'presence-updated', ...snapshot(2, 3) }));
  expect(result.current.snapshot.rooms.lounge?.count).toBe(2);
  act(() => bus.emit({ type: 'presence-updated', ...snapshot(1, 2) }));
  expect(result.current.snapshot.rooms.lounge?.count).toBe(2);
});

test('join/leave events win over an earlier HTTP request and a restarted server retires old events', async () => {
  const bus = createVoiceRealtimeBus(), pending = deferred<unknown>();
  const api = apiFor(() => pending.promise);
  const { result } = renderHook(() => useRoomPresence({ api, rooms, joinedRoomId: null, voiceStatus: 'idle', realtimeBus: bus }));
  act(() => bus.emit({ type: 'presence-updated', ...snapshot(2, 3) }));
  await act(async () => { pending.resolve(snapshot(0, 1)); });
  expect(result.current.snapshot.rooms.lounge?.count).toBe(2);
  act(() => bus.emit({ type: 'presence-updated', ...snapshot(1, 4) }));
  expect(result.current.snapshot.rooms.lounge?.count).toBe(1);
  const restarted = { ...snapshot(0, 1), version: { epoch: '22222222-2222-4222-8222-222222222222', sequence: 1 } };
  act(() => bus.emit({ type: 'presence-updated', ...restarted }));
  expect(result.current.snapshot.rooms.lounge?.count).toBe(0);
  act(() => bus.emit({ type: 'presence-updated', ...snapshot(2, 99) }));
  act(() => bus.emit({ type: 'presence-updated', status: 'available', rooms: snapshot(2, 99).rooms }));
  expect(result.current.snapshot.rooms.lounge?.count).toBe(0);
});

test('presence never carries over between accounts and late requests cannot repopulate a logged-out view', async () => {
  const first = apiFor(async () => snapshot(2, 1));
  const pending = deferred<unknown>(), second = apiFor(() => pending.promise);
  const { result, rerender } = renderHook(({ api }: { api: SessionApi | null }) => useRoomPresence({ api, rooms, joinedRoomId: null, voiceStatus: 'idle' }), { initialProps: { api: first as SessionApi | null } });
  await waitFor(() => expect(result.current.snapshot.rooms.lounge?.count).toBe(2));
  rerender({ api: second });
  expect(result.current.snapshot).toEqual({ status: 'unavailable', rooms: {} });
  rerender({ api: null });
  await act(async () => { pending.resolve(snapshot(1, 2)); });
  expect(result.current.snapshot).toEqual({ status: 'unavailable', rooms: {} });
});

test('network failure becomes unavailable and realtime or voice reconnect fetches a fresh snapshot', async () => {
  const bus = createVoiceRealtimeBus();
  const api = apiFor(async () => snapshot(2, 1));
  const request = api.request as jest.Mock;
  const { result, rerender } = renderHook(({ voiceStatus }) => useRoomPresence({ api, rooms, joinedRoomId: null, voiceStatus, realtimeBus: bus }), { initialProps: { voiceStatus: 'idle' } });
  await waitFor(() => expect(result.current.snapshot.rooms.lounge?.count).toBe(2));
  request.mockRejectedValueOnce(new Error('LiveKit unavailable'));
  rerender({ voiceStatus: 'reconnecting' });
  await waitFor(() => expect(result.current.snapshot.status).toBe('unavailable'));
  request.mockResolvedValueOnce(snapshot(1, 3));
  act(() => bus.emit({ type: 'reconnected' }));
  await waitFor(() => expect(result.current.snapshot.rooms.lounge?.count).toBe(1));
});

test('heartbeats suppress HTTP polling; stale snapshots expire while a fallback request hangs', async () => {
  jest.useFakeTimers();
  const bus = createVoiceRealtimeBus();
  const api = apiFor(async () => snapshot(1, 1));
  const { result } = renderHook(() => useRoomPresence({ api, rooms, joinedRoomId: null, voiceStatus: 'idle', realtimeBus: bus }));
  await act(async () => {});
  for (let sequence = 2; sequence <= 4; sequence++) {
    await act(async () => { jest.advanceTimersByTime(10_000); });
    act(() => bus.emit({ type: 'presence-updated', ...snapshot(1, sequence) }));
  }
  expect(api.request).toHaveBeenCalledTimes(1);
  const pending = deferred<unknown>();
  (api.request as jest.Mock).mockReturnValue(pending.promise);
  await act(async () => { jest.advanceTimersByTime(30_000); });
  expect(api.request).toHaveBeenCalledTimes(2);
  expect(result.current.snapshot).toEqual({ status: 'unavailable', rooms: {} });
  await act(async () => { pending.resolve(snapshot(0, 9)); });
  expect(result.current.snapshot.rooms.lounge?.count).toBe(0);
});

test('closed workspaces do not poll; opening, room catalog changes, and focus refresh presence', async () => {
  const pending = deferred<unknown>();
  const api = apiFor(() => pending.promise);
  const { result, rerender } = renderHook(({ active, catalog }) => useRoomPresence({ api, rooms: catalog, joinedRoomId: null, voiceStatus: 'idle', active }), { initialProps: { active: false, catalog: rooms } });
  expect(api.request).not.toHaveBeenCalled();
  rerender({ active: true, catalog: rooms });
  act(() => { void result.current.refresh(); window.dispatchEvent(new Event('focus')); });
  expect(api.request).toHaveBeenCalledTimes(1);
  await act(async () => { pending.resolve(snapshot(1, 1)); });
  (api.request as jest.Mock).mockResolvedValue(snapshot(0, 2));
  rerender({ active: true, catalog: [{ ...rooms[0]!, id: 'replacement' }] });
  await waitFor(() => expect(api.request).toHaveBeenCalledTimes(2));
  act(() => window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(api.request).toHaveBeenCalledTimes(3));
});

test('deleted rooms cannot reappear in late presence snapshots', async () => {
  const bus = createVoiceRealtimeBus();
  const api = apiFor(async () => snapshot(1, 1));
  const { result } = renderHook(() => useRoomPresence({ api, rooms, joinedRoomId: null, voiceStatus: 'idle', realtimeBus: bus }));
  await waitFor(() => expect(result.current.snapshot.rooms.lounge?.count).toBe(1));
  act(() => bus.emit({ type: 'room-deleted', roomId: 'lounge' }));
  act(() => bus.emit({ type: 'presence-updated', ...snapshot(2, 2) }));
  expect(result.current.snapshot.rooms.lounge).toBeUndefined();
});
