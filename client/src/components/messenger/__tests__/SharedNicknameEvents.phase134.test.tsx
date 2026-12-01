import { act, render, screen, waitFor } from '@testing-library/react';
import type { SessionApi } from '@/api/sessionApi';
import type { ChatMessage } from '@/messaging/messageModel';
import { notifyViewerNicknamesChanged } from '@/voice/viewerVoiceNames';
import { mergeSharedNicknameTimeline } from '../authenticatedChatPresentation';
import { useSharedNicknameEvents } from '../useSharedNicknameEvents';

const event = (sequence: number, actorId: string, targetId: string, nickname: string | null) => ({
  eventId: `notice-${sequence}`, sequence, actorId, targetId, actorName: actorId, targetName: targetId,
  nickname, timestamp: `2026-11-30T00:00:0${sequence}.000Z`,
});
const api = (viewer: string, pages: unknown[]) => ({ actor: { id: viewer }, request: jest.fn().mockImplementation(async () => pages.shift()) }) as unknown as SessionApi;
function Notices({ source, conversation = 'dm-one' }: { source: SessionApi; conversation?: string }) {
  const result = useSharedNicknameEvents(source, conversation, 'bondao-id|hiepdao-id');
  return <section>{result.messages.map(message => <p key={message.id}>{message.content}</p>)}{result.error && <span>unavailable</span>}</section>;
}

test('both authenticated viewers load the same paginated, durable set and clear notices in chronological order', async () => {
  const first = { items: [event(3, 'bondao-id', 'hiepdao-id', null), event(2, 'hiepdao-id', 'bondao-id', 'Bon Cute')], nextCursor: 'page2' };
  const second = { items: [event(1, 'hiepdao-id', 'hiepdao-id', 'hip')], nextCursor: null };
  const a = api('hiepdao-id', [first, second]), b = api('bondao-id', [first, second]);
  const view = render(<Notices source={a} />);
  await waitFor(() => expect(screen.getAllByText(/nickname/)).toHaveLength(3));
  expect(screen.getAllByText(/nickname/).map(node => node.textContent)).toEqual([
    "hiepdao-id set hiepdao-id's nickname to hip",
    "hiepdao-id set bondao-id's nickname to Bon Cute",
    "bondao-id removed hiepdao-id's nickname",
  ]);
  expect(a.request).toHaveBeenCalledTimes(2);
  view.rerender(<Notices source={b} />);
  await waitFor(() => expect(b.request).toHaveBeenCalledTimes(2));
  expect(screen.getAllByText(/nickname/)).toHaveLength(3);
});

test('authorized realtime hint refetches notices without a page refresh; switching accounts discards stale aliases', async () => {
  const old = { items: [event(1, 'hiepdao-id', 'bondao-id', 'Bon')], nextCursor: null };
  const updated = { items: [event(2, 'bondao-id', 'bondao-id', 'Bon Cute'), event(1, 'hiepdao-id', 'bondao-id', 'Bon')], nextCursor: null };
  const a = api('hiepdao-id', [old, updated]), b = api('bondao-id', [{ items: [], nextCursor: null }]);
  const view = render(<Notices source={a} />);
  await waitFor(() => expect(screen.getByText("hiepdao-id set bondao-id's nickname to Bon")).toBeInTheDocument());
  act(() => notifyViewerNicknamesChanged('bondao-id'));
  expect(a.request).toHaveBeenCalledTimes(1);
  act(() => notifyViewerNicknamesChanged('hiepdao-id'));
  await waitFor(() => expect(screen.getByText("bondao-id set bondao-id's nickname to Bon Cute")).toBeInTheDocument());
  view.rerender(<Notices source={b} />);
  await waitFor(() => expect(b.request).toHaveBeenCalledTimes(1));
  expect(screen.queryByText(/Bon Cute/)).not.toBeInTheDocument();
});

test('system notices interleave old and new encrypted messages by server time without changing ciphertext rows', () => {
  const message = (id: string, timestamp: string): ChatMessage => ({ id, conversationId: 'dm-one', senderId: 'bondao-id', senderName: 'bondao', content: id,
    timestamp, type: 'text', deliveryStatus: 'sent' });
  const older = message('old', '2026-11-30T00:00:00.000Z'), newer = message('new', '2026-11-30T00:00:04.000Z');
  const notice = { ...message('nickname:notice-2', '2026-11-30T00:00:02.000Z'), type: 'system' as const };
  expect(mergeSharedNicknameTimeline([older, newer], [notice], []).map(item => item.id)).toEqual(['old', 'nickname:notice-2', 'new']);
  expect(older.senderName).toBe('bondao');
  const tied = [
    { ...notice, id: 'nickname:00000000000000000002:second' },
    { ...notice, id: 'nickname:00000000000000000001:first' },
  ];
  expect(mergeSharedNicknameTimeline([], tied, []).map(item => item.id)).toEqual([
    'nickname:00000000000000000001:first', 'nickname:00000000000000000002:second',
  ]);
});
