import { fireEvent, render, screen } from '@testing-library/react';
import { ConversationHeader } from '../ConversationHeader';

test('editing one nickname never resubmits the unchanged peer alias or transfers its writer', () => {
  const save = jest.fn(async (_patch: Record<string, string | null>) => true);
  render(<ConversationHeader name="HIHIA" type="direct" connectionStatus="connected" transportMode="realtime" securityStatus={null} showCalls={false}
    customization={{ viewerId: 'hiepdao-id', conversationId: 'dm-one', themeId: 'default', canEdit: true, onChangeTheme: jest.fn(), onSaveNicknames: save, participants: [
      { id: 'hiepdao-id', username: 'hiepdao', displayName: 'hiepdao', nickname: 'bon bonaa' },
      { id: 'bondao-id', username: 'bondao', displayName: 'bondao', nickname: 'hihia' },
    ] }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }));
  fireEvent.change(screen.getByLabelText(/hiepdao.*@hiepdao/), { target: { value: 'Updated self label' } });
  fireEvent.submit(screen.getByRole('form', { name: 'Conversation nicknames' }));
  expect(save).toHaveBeenCalledWith({ 'hiepdao-id': 'Updated self label' });
  expect(save.mock.calls[0]?.[0]).not.toHaveProperty('bondao-id');
});
test('unchanged or whitespace-only nickname edits cause no write; clearing a changed peer remains explicit', () => {
  const save = jest.fn(async (_patch: Record<string, string | null>) => true);
  render(<ConversationHeader name="HIHIA" type="direct" connectionStatus="connected" transportMode="realtime" securityStatus={null} showCalls={false}
    customization={{ viewerId: 'hiepdao-id', conversationId: 'dm-one', themeId: 'default', canEdit: true, onChangeTheme: jest.fn(), onSaveNicknames: save, participants: [
      { id: 'hiepdao-id', username: 'hiepdao', displayName: 'hiepdao' },
      { id: 'bondao-id', username: 'bondao', displayName: 'bondao', nickname: 'hihia' },
    ] }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Conversation settings' }));
  const form = screen.getByRole('form', { name: 'Conversation nicknames' });
  fireEvent.submit(form); expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/bondao.*@bondao/), { target: { value: ' hihia ' } }); fireEvent.submit(form); expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/bondao.*@bondao/), { target: { value: '' } }); fireEvent.submit(form); expect(save).toHaveBeenCalledWith({ 'bondao-id': null });
});
