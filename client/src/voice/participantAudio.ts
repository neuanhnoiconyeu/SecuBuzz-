export interface ParticipantAudioPreference {
  muted: boolean;
  volume: number;
}

export const MIN_PARTICIPANT_VOLUME = 0;
export const MAX_PARTICIPANT_VOLUME = 200;
export const PARTICIPANT_VOLUME_STEP = 5;
export const DEFAULT_PARTICIPANT_VOLUME = 100;

export const DEFAULT_PARTICIPANT_AUDIO: ParticipantAudioPreference = Object.freeze({
  muted: false,
  volume: DEFAULT_PARTICIPANT_VOLUME,
});

export function normalizeParticipantVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_PARTICIPANT_VOLUME;
  const clamped = Math.min(MAX_PARTICIPANT_VOLUME, Math.max(MIN_PARTICIPANT_VOLUME, value));
  return Math.round(clamped / PARTICIPANT_VOLUME_STEP) * PARTICIPANT_VOLUME_STEP;
}

export function effectiveAudioGain(preference: ParticipantAudioPreference): number {
  if (preference.muted) return 0;
  return normalizeParticipantVolume(preference.volume) / 100;
}

type GainTrackNodes = {
  element: HTMLAudioElement;
  sourceNode: MediaStreamAudioSourceNode;
  gainNode: GainNode;
};

type AudioTrackVolumeLike = {
  setVolume?(volume: number): void;
};

/**
 * Coordinates HTMLAudioElement volume (0..1) and lazily-created Web Audio GainNode
 * amplification (> 1.0 up to 2.0) for remote tracks without duplicate playback or leaks.
 */
export class RemoteAudioGainSession {
  #context: AudioContext | null = null;
  #nodes = new Map<HTMLAudioElement, GainTrackNodes>();

  #getAudioContextConstructor(): (new () => AudioContext) | null {
    if (typeof window === 'undefined') return null;
    const win = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
    return win.AudioContext ?? win.webkitAudioContext ?? null;
  }

  #ensureContext(): AudioContext | null {
    if (this.#context && this.#context.state !== 'closed') return this.#context;
    const Ctor = this.#getAudioContextConstructor();
    if (!Ctor) return null;
    try {
      this.#context = new Ctor();
      return this.#context;
    } catch {
      return null;
    }
  }

  #ensureGainNodes(element: HTMLAudioElement): GainTrackNodes | null {
    const existing = this.#nodes.get(element);
    if (existing) return existing;
    const stream = element.srcObject;
    if (!stream || typeof stream !== 'object') return null;
    const context = this.#ensureContext();
    if (!context || typeof context.createMediaStreamSource !== 'function' || typeof context.createGain !== 'function') {
      return null;
    }
    try {
      if (context.state === 'suspended' && typeof context.resume === 'function') {
        void context.resume().catch(() => {});
      }
      const sourceNode = context.createMediaStreamSource(stream as MediaStream);
      const gainNode = context.createGain();
      sourceNode.connect(gainNode);
      gainNode.connect(context.destination);
      // Mute the underlying media element whenever Web Audio owns playback to avoid duplicate audio.
      element.muted = true;
      element.volume = 0;
      const entry: GainTrackNodes = { element, sourceNode, gainNode };
      this.#nodes.set(element, entry);
      return entry;
    } catch {
      return null;
    }
  }

  apply(element: HTMLAudioElement, track: AudioTrackVolumeLike | null | undefined, preference: ParticipantAudioPreference): void {
    const gain = effectiveAudioGain(preference);
    const activeNodes = this.#nodes.get(element);
    if (activeNodes || gain > 1) {
      const nodes = activeNodes ?? this.#ensureGainNodes(element);
      if (nodes) {
        if (this.#context?.state === 'suspended' && typeof this.#context.resume === 'function') {
          void this.#context.resume().catch(() => {});
        }
        element.muted = true;
        element.volume = 0;
        nodes.gainNode.gain.value = gain;
        return;
      }
    }
    const clamped = Math.min(1, Math.max(0, gain));
    element.muted = clamped === 0;
    element.volume = clamped;
    if (typeof track?.setVolume === 'function') {
      try { track.setVolume(clamped); } catch { /* Element volume remains applied cleanly. */ }
    }
  }

  detach(element: HTMLAudioElement): void {
    const entry = this.#nodes.get(element);
    if (entry) {
      try { entry.sourceNode.disconnect(); } catch { /* Already disconnected. */ }
      try { entry.gainNode.disconnect(); } catch { /* Already disconnected. */ }
      this.#nodes.delete(element);
      element.muted = false;
      element.volume = 1;
    }
    if (this.#nodes.size === 0) {
      this.#closeContext();
    }
  }

  #closeContext(): void {
    const context = this.#context;
    this.#context = null;
    if (context && context.state !== 'closed' && typeof context.close === 'function') {
      void Promise.resolve(context.close()).catch(() => {});
    }
  }

  dispose(): void {
    for (const element of [...this.#nodes.keys()]) {
      this.detach(element);
    }
    this.#closeContext();
  }
}
