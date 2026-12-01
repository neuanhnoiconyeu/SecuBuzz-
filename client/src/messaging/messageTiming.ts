type Stage = 'prepare-start' | 'prepare-end' | 'encrypt-end' | 'receive-decrypt-start' | 'receive-decrypt-end' |
  'history-start' | 'history-fetch-end' | 'history-decrypt-end' | 'reconcile-end';

/** Opt-in measurement port for a local browser harness. Message content and keys stay out of traces. */
export function measureMessageStage(stage: Stage, messageId?: string) {
  if (typeof window === 'undefined' || window.location.hostname !== 'localhost') return;
  const browser = window as Window & { secubuzzMessageTiming?: (stage: Stage, at: number, messageId?: string) => void };
  browser.secubuzzMessageTiming?.(stage, performance.timeOrigin + performance.now(), messageId);
}
