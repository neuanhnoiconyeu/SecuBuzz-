import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import { DataStack, delay } from './support/stack.ts';

let stack: DataStack;
before(async () => { stack = await DataStack.start(); });
after(async () => { await stack?.close(); });

test('committed nickname changes notify both authorized sockets without broadcasting alias text or duplicate retries', async () => {
  const { alice, bob, conversationId } = await stack.pair('nick-shared-a', 'nick-shared-b');
  const stranger = await stack.person('nick-shared-outsider');
  const a = await stack.connect(alice), b = await stack.connect(bob), c = await stack.connect(stranger);
  const aMark = a.mark(), bMark = b.mark(), cMark = c.mark();
  const path = `/api/conversations/${conversationId}/preferences?contractVersion=2`;
  const change = { nicknames: { [bob.id]: 'Bob shared' }, operationId: randomUUID() };
  const first = await alice.browser.mutate('PATCH', path, change);
  assert.equal(first.status, 200); assert.equal(first.body.nicknameChangeCount, 1);
  const aHint = await a.waitFor('conversation:updated', () => true, { since: aMark });
  const bHint = await b.waitFor('conversation:updated', () => true, { since: bMark });
  for (const hint of [aHint, bHint]) {
    assert.equal(hint.conversationId, conversationId);
    assert.deepEqual(Object.keys(hint).sort(), ['conversationId', 'updatedAt']);
    assert.ok(!JSON.stringify(hint).includes('Bob shared'));
  }
  assert.deepEqual((await bob.browser.request(`/api/conversations/${conversationId}?contractVersion=2`)).body.conversation.nicknames,
    { [bob.id]: 'Bob shared' });
  await delay(100);assert.equal(c.events('conversation:updated', cMark).length, 0);
  const after = b.mark();
  assert.equal((await alice.browser.mutate('PATCH', path, change)).body.nicknameChangeCount, 0);
  assert.equal((await bob.browser.mutate('PATCH', path, { nicknames: { [bob.id]: 'Bob shared' }, operationId: randomUUID() })).body.nicknameChangeCount, 0);
  await delay(100);assert.equal(b.events('conversation:updated', after).length, 0);
});
