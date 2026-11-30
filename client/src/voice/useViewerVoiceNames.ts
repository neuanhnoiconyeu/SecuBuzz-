import { useEffect, useState } from 'react';
import type { SessionApi } from '@/api/sessionApi';
import { EMPTY_VIEWER_VOICE_NAMES, loadViewerVoiceNames, VIEWER_NICKNAMES_CHANGED, type ViewerVoiceNames } from './viewerVoiceNames';

export function useViewerVoiceNames(api: SessionApi | null, enabled: boolean): ViewerVoiceNames {
  const [state, setState] = useState<{ api: SessionApi; names: ViewerVoiceNames } | null>(null);
  useEffect(() => {
    if (!api || !enabled) return;
    let active = true;
    let controller: AbortController | null = null;
    const refresh = async () => {
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const names = await loadViewerVoiceNames(api, request.signal);
        if (active && !request.signal.aborted) setState({ api, names });
      } catch {
        // An older backend, incomplete response or lost authorization always falls back to account names.
        if (active && !request.signal.aborted) setState({ api, names: EMPTY_VIEWER_VOICE_NAMES });
      }
    };
    const changed = (event: Event) => {
      if ((event as CustomEvent<{ viewerId?: string }>).detail?.viewerId === api.actor.id) void refresh();
    };
    const visible = () => { if (document.visibilityState === 'visible') void refresh(); };
    void refresh();
    const interval = window.setInterval(visible, 30_000);
    window.addEventListener(VIEWER_NICKNAMES_CHANGED, changed);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(interval);
      window.removeEventListener(VIEWER_NICKNAMES_CHANGED, changed);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [api, enabled]);
  return api && state?.api === api ? state.names : EMPTY_VIEWER_VOICE_NAMES;
}
