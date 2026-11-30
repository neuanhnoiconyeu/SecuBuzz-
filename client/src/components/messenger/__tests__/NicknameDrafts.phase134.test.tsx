import { act, fireEvent, render, screen } from '@testing-library/react';
import { ConversationHeader, type ConversationHeaderProps, type ConversationCustomizationProps } from '../ConversationHeader';

const hiep = 'hiepdao-id', bon = 'bondao-id';
const participants = [
  { id: hiep, username: 'hiepdao', displayName: 'hiepdao' },
  { id: bon, username: 'bondao', displayName: 'bondao' },
];
type Options = { viewer?: string; conversation?: string; names?: Record<string, string>; save?: (patch: Record<string, string | null>) => Promise<boolean>; saving?: boolean; error?: string | null; presence?: 'online' | 'away' };
function props({ viewer = hiep, conversation = 'dm-one', names = {}, save = async () => true, saving = false, error = null, presence = 'online' }: Options = {}): ConversationHeaderProps {
  const customization: ConversationCustomizationProps & { viewerId: string; conversationId: string } = {
    viewerId: viewer, conversationId: conversation, themeId: 'default', canEdit: true, saving, error,
    onChangeTheme: jest.fn(), onSaveNicknames: save,
    participants: participants.map(p => ({ ...p, ...(names[p.id] ? { nickname: names[p.id] } : {}) })),
  };
  return { name: 'bondao', type: 'direct', connectionStatus: 'connected', transportMode: 'realtime', securityStatus: null, showCalls: false, presence, customization };
}
const input = (id: string) => screen.getByRole('textbox', { name: new RegExp(id === hiep ? 'hiepdao.*@hiepdao' : 'bondao.*@bondao') });
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }));
const type = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });
const submit = async () => { await act(async () => { fireEvent.submit(screen.getByRole('form', { name: 'Conversation nicknames' })); }); };
function deferred() { let resolve!: (value: boolean) => void; const promise = new Promise<boolean>(r => { resolve = r; }); return { promise, resolve }; }

test.each([hiep, bon])('unsaved %s typing survives repeated presence/connection renders without remounting the input', target => {
  const save = jest.fn(async () => true); const view = render(<ConversationHeader {...props({ save })} />);open();
  const field = input(target);const value = target === hiep ? 'hihihi' : 'bonb draft';type(target, value);
  for (let i = 0; i < 4; i++) view.rerender(<ConversationHeader {...props({ save, presence: i % 2 ? 'online' : 'away' })} connectionStatus={i % 2 ? 'connected' : 'reconnecting'} />);
  expect(input(target)).toBe(field);expect(input(target)).toHaveValue(value);expect(save).not.toHaveBeenCalled();
});

test('background nickname refetch cannot replace either dirty field or resubmit an untouched peer preference', async () => {
  const save = jest.fn(async () => true);const view = render(<ConversationHeader {...props({ names: { [bon]: 'saved peer' }, save })} />);open();type(hiep, 'hihihi');
  view.rerender(<ConversationHeader {...props({ names: { [hiep]: 'stale self', [bon]: 'remote peer' }, save })} />);
  expect(input(hiep)).toHaveValue('hihihi');await submit();expect(save).toHaveBeenLastCalledWith({ [hiep]: 'hihihi' });
  type(bon, 'local peer');view.rerender(<ConversationHeader {...props({ names: {}, save })} />);expect(input(hiep)).toHaveValue('hihihi');expect(input(bon)).toHaveValue('local peer');
});

test('failed save preserves edited self and explicit peer clear through saving/error rerenders, and allows retry', async () => {
  const request = deferred();const save = jest.fn().mockImplementationOnce(() => request.promise).mockResolvedValue(true);
  const names = { [hiep]: 'saved self', [bon]: 'saved peer' };const view = render(<ConversationHeader {...props({ names, save })} />);open();type(hiep, 'hihihi');fireEvent.click(screen.getByRole('button', { name: 'Clear nickname for bondao' }));
  fireEvent.submit(screen.getByRole('form', { name: 'Conversation nicknames' }));view.rerender(<ConversationHeader {...props({ names, save, saving: true })} />);
  expect(input(hiep)).toHaveValue('hihihi');expect(input(bon)).toHaveValue('');expect(input(hiep)).toBeDisabled();
  await act(async () => request.resolve(false));view.rerender(<ConversationHeader {...props({ names, save, error: 'Could not save conversation settings.' })} />);
  expect(screen.getByRole('alert')).toHaveTextContent('Could not save');expect(input(hiep)).toHaveValue('hihihi');expect(input(bon)).toHaveValue('');
  await submit();expect(save).toHaveBeenLastCalledWith({ [hiep]: 'hihihi', [bon]: null });expect(save).toHaveBeenCalledTimes(2);
});

test('save success acknowledges normalized drafts without stale refetch resets or duplicate/unchanged writes', async () => {
  const save = jest.fn(async () => true);const view = render(<ConversationHeader {...props({ save })} />);open();type(hiep, ' hihihi ');type(bon, ' bonb ');await submit();
  expect(save).toHaveBeenLastCalledWith({ [hiep]: 'hihihi', [bon]: 'bonb' });expect(input(hiep)).toHaveValue('hihihi');expect(input(bon)).toHaveValue('bonb');
  view.rerender(<ConversationHeader {...props({ save, names: {} })} />);expect(input(hiep)).toHaveValue('hihihi');await submit();expect(save).toHaveBeenCalledTimes(1);
  type(bon, 'BonB2');await submit();expect(save).toHaveBeenLastCalledWith({ [bon]: 'BonB2' });
});

test('closing/reopening initializes latest server values and discards only the closed form drafts', () => {
  const view = render(<ConversationHeader {...props({ names: { [hiep]: 'initial self' } })} />);open();type(hiep, 'unsaved self');type(bon, 'unsaved peer');
  fireEvent.click(screen.getByRole('button', { name: 'Close conversation settings' }));view.rerender(<ConversationHeader {...props({ names: { [hiep]: 'latest self', [bon]: 'latest peer' } })} />);open();
  expect(input(hiep)).toHaveValue('latest self');expect(input(bon)).toHaveValue('latest peer');
});

test('conversation switch resets self/peer drafts even when participant IDs are identical', () => {
  const view = render(<ConversationHeader {...props({ names: { [hiep]: 'one self', [bon]: 'one peer' } })} />);open();type(hiep, 'one unsaved');
  view.rerender(<ConversationHeader {...props({ conversation: 'dm-two', names: { [hiep]: 'two self', [bon]: 'two peer' } })} />);expect(input(hiep)).toHaveValue('two self');expect(input(bon)).toHaveValue('two peer');type(bon, 'two unsaved');
  view.rerender(<ConversationHeader {...props({ names: { [hiep]: 'one self', [bon]: 'one peer' } })} />);expect(input(hiep)).toHaveValue('one self');expect(input(bon)).toHaveValue('one peer');
});

test('viewer switch keeps two independent persisted self/peer maps across edits, clear and refresh', async () => {
  const store = new Map<string, Record<string, string>>([[hiep, { [hiep]: 'hip', [bon]: 'bonb' }], [bon, { [hiep]: 'Hiep for B', [bon]: 'B self' }]]);
  const saveFor = (viewer: string) => jest.fn(async (patch: Record<string, string | null>) => { const next = { ...store.get(viewer) };for (const [id, value] of Object.entries(patch)) { if (value === null) delete next[id];else next[id] = value; }store.set(viewer, next);return true; });
  const saveA = saveFor(hiep), saveB = saveFor(bon);const view = render(<ConversationHeader {...props({ names: store.get(hiep)!, save: saveA })} />);open();type(hiep, 'hihihi');type(bon, 'A peer');await submit();
  view.rerender(<ConversationHeader {...props({ viewer: bon, names: store.get(bon)!, save: saveB })} />);expect(input(hiep)).toHaveValue('Hiep for B');expect(input(bon)).toHaveValue('B self');type(hiep, 'B peer');type(bon, 'B own');await submit();
  view.rerender(<ConversationHeader {...props({ names: store.get(hiep)!, save: saveA })} />);expect(input(hiep)).toHaveValue('hihihi');expect(input(bon)).toHaveValue('A peer');fireEvent.click(screen.getByRole('button', { name: 'Clear nickname for bondao' }));await submit();
  expect(store.get(hiep)).toEqual({ [hiep]: 'hihihi' });expect(store.get(bon)).toEqual({ [hiep]: 'B peer', [bon]: 'B own' });
  view.rerender(<ConversationHeader {...props({ viewer: bon, names: store.get(bon)!, save: saveB })} />);expect(input(hiep)).toHaveValue('B peer');expect(input(bon)).toHaveValue('B own');expect(saveA).toHaveBeenLastCalledWith({ [bon]: null });
});

test('late save completion from the prior viewer cannot alter the newly opened viewer form', async () => {
  const request = deferred();const view = render(<ConversationHeader {...props({ save: () => request.promise })} />);open();type(hiep, 'A pending');
  fireEvent.submit(screen.getByRole('form', { name: 'Conversation nicknames' }));view.rerender(<ConversationHeader {...props({ viewer: bon, names: { [hiep]: 'B peer', [bon]: 'B self' } })} />);
  await act(async () => request.resolve(true));expect(input(hiep)).toHaveValue('B peer');expect(input(bon)).toHaveValue('B self');
});
