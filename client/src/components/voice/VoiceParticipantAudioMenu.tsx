import { useEffect, useId, useRef } from 'react';
import { RotateCcw, SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import {
  DEFAULT_PARTICIPANT_VOLUME,
  MAX_PARTICIPANT_VOLUME,
  MIN_PARTICIPANT_VOLUME,
  PARTICIPANT_VOLUME_STEP,
  type ParticipantAudioPreference,
} from '@/voice/participantAudio';

interface VoiceParticipantAudioMenuProps {
  participantId: string;
  participantName: string;
  preference: ParticipantAudioPreference;
  open: boolean;
  onOpenChange(open: boolean): void;
  onToggleMute(): void;
  onVolumeChange(volume: number): void;
  onResetVolume(): void;
}

/** Accessible per-participant audio controls popover with trigger button and keyboard dismissal. */
export function VoiceParticipantAudioMenu({
  participantId,
  participantName,
  preference,
  open,
  onOpenChange,
  onToggleMute,
  onVolumeChange,
  onResetVolume,
}: VoiceParticipantAudioMenuProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const sliderId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !rootRef.current?.contains(target)) {
        onOpenChange(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        triggerRef.current?.focus();
        onOpenChange(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div
      ref={rootRef}
      className="voice-audio-menu-anchor"
      data-participant-audio-controls={participantId}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`voice-audio-menu-trigger ${open ? 'is-open' : ''}`}
        aria-label={`Audio options for ${participantName}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={`Audio options for ${participantName}`}
        onClick={() => onOpenChange(!open)}
      >
        <SlidersHorizontal size={15} aria-hidden="true" />
      </button>
      {open && (
        <div
          className="voice-audio-menu"
          role="dialog"
          aria-modal="false"
          aria-label={`Audio options for ${participantName}`}
        >
          <div className="voice-audio-menu-header">
            <strong>{participantName}</strong>
          </div>
          <button
            type="button"
            className={`voice-audio-menu-action ${preference.muted ? 'is-muted' : ''}`}
            aria-pressed={preference.muted}
            onClick={onToggleMute}
          >
            {preference.muted ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
            <span>{preference.muted ? 'Unmute for Me' : 'Mute for Me'}</span>
          </button>
          <div className="voice-audio-slider-group">
            <div className="voice-audio-slider-label">
              <label htmlFor={sliderId}>User Volume</label>
              <span>{preference.volume}%</span>
            </div>
            <input
              id={sliderId}
              type="range"
              className="voice-audio-slider"
              min={MIN_PARTICIPANT_VOLUME}
              max={MAX_PARTICIPANT_VOLUME}
              step={PARTICIPANT_VOLUME_STEP}
              value={preference.volume}
              aria-label={`User volume for ${participantName}`}
              aria-valuetext={`${preference.volume}%`}
              onChange={(event) => onVolumeChange(Number(event.target.value))}
            />
          </div>
          <button
            type="button"
            className="voice-audio-menu-action voice-audio-reset"
            disabled={preference.volume === DEFAULT_PARTICIPANT_VOLUME}
            onClick={onResetVolume}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>Reset Volume to 100%</span>
          </button>
        </div>
      )}
    </div>
  );
}
