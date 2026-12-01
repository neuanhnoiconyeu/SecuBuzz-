import { useCallback, useEffect, useRef, useState } from 'react';
import { safeApiMessage, type SessionApi } from '@/api/sessionApi';
import { getConversationTheme, type ConversationThemeId } from '../../../shared/conversationThemes';

interface GroupPreferences {
  id: string;
  themeId: ConversationThemeId;
  nicknames: Record<string, string>;
  archived: boolean;
}

export function useGroupPreferences(api: SessionApi, groupId: string | null) {
  const [snapshot, setSnapshot] = useState<GroupPreferences | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const sequence = useRef(0);
  const selected = useRef(groupId);
  selected.current = groupId;
  const operation = useRef<{ fingerprint: string; id: string } | null>(null);
  const writing = useRef(false);
  const path = groupId ? `/api/conversations/${encodeURIComponent(groupId)}/group-preferences` : null;
  const refresh = useCallback(async (signal?: AbortSignal) => {
    if (!groupId || !path || writing.current) return;
    const version = ++sequence.current;
    try {
      const result = await api.request(path, signal ? { signal } : undefined) as { preferences: GroupPreferences };
      if (selected.current === groupId && version === sequence.current && result.preferences.id === groupId) {
        setSnapshot(result.preferences);
        setError('');
      }
    } catch (failure) {
      if (!signal?.aborted && selected.current === groupId && version === sequence.current) {
        setSnapshot(null);
        setError(safeApiMessage(failure, 'Could not load group preferences.'));
      }
    }
  }, [api, groupId, path]);
  useEffect(() => {
    if (!groupId) return;
    const controller = new AbortController();
    setError('');
    void refresh(controller.signal);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh(controller.signal);
    }, 15000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [groupId, refresh]);

  const save = async (patch: { themeId?: ConversationThemeId; nicknames?: Record<string, string | null> }) => {
    if (!path || writing.current) return false;
    const fingerprint = JSON.stringify([path, patch.themeId, Object.entries(patch.nicknames ?? {}).sort()]);
    if (operation.current?.fingerprint !== fingerprint) operation.current = { fingerprint, id: crypto.randomUUID() };
    writing.current = true;
    setSaving(true);
    setError('');
    ++sequence.current;
    try {
      const result = await api.request(path, { method: 'PATCH', body: { ...patch, operationId: operation.current.id } }) as { preferences: GroupPreferences };
      operation.current = null;
      if (selected.current === groupId && result.preferences.id === groupId) setSnapshot(result.preferences);
      return true;
    } catch (failure) {
      if (selected.current === groupId) setError(safeApiMessage(failure, 'Could not save group preferences.'));
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  };
  const preferences = snapshot?.id === groupId ? snapshot : null;
  return { preferences, themeId: getConversationTheme(preferences?.themeId).id, error, saving, refresh, save };
}
