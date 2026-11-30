import { useCallback, useEffect, useRef, useState } from 'react';
import { Expand, Maximize, Maximize2, Minimize, Minimize2, MonitorOff, Shrink, ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui';
import type { VoiceScreenStream } from '@/voice/useLiveVoiceRoom';
import { VoiceVideo, type VideoPlaybackState } from './VoiceMedia';

type NativeFullscreenVideo = HTMLVideoElement & {
  webkitEnterFullscreen?(): void;
  webkitExitFullscreen?(): void;
  webkitDisplayingFullscreen?: boolean;
  webkitSupportsFullscreen?: boolean;
};

const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3] as const;

interface VoiceScreenShareViewerProps {
  stream: VoiceScreenStream;
  onStopWatching(): void;
}

/** Dedicated stream viewer with fit-to-screen, zoom, minimize, expand, and fullscreen controls. */
export function VoiceScreenShareViewer({ stream, onStopWatching }: VoiceScreenShareViewerProps) {
  const containerRef = useRef<HTMLElement>(null);
  const [zoomIndex, setZoomIndex] = useState(2); // 1.0 (100% / Fit to screen)
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenSupported, setFullscreenSupported] = useState(false);
  const [fullscreenError, setFullscreenError] = useState<string | null>(null);
  const [playback, setPlayback] = useState<{ track: VoiceScreenStream['track']; state: VideoPlaybackState }>({ track: null, state: 'loading' });
  const requests = useRef({ version: 0, busy: false }).current;

  const zoom = ZOOM_STEPS[zoomIndex] ?? 1;
  const videoState = playback.track === stream.track ? playback.state : 'loading';
  const onPlaybackState = useCallback((state: VideoPlaybackState) => setPlayback({ track: stream.track, state }), [stream.track]);

  useEffect(() => {
    const element = containerRef.current;
    const video = element?.querySelector<NativeFullscreenVideo>('video');
    requests.busy = false;
    setFullscreenError(null);
    const sync = () => {
      setFullscreen(Boolean(element && (document.fullscreenElement === element || video?.webkitDisplayingFullscreen)));
      setFullscreenSupported(
        Boolean(element?.requestFullscreen && document.fullscreenEnabled !== false) ||
        Boolean(video?.webkitEnterFullscreen && video.webkitSupportsFullscreen !== false),
      );
    };
    sync();
    document.addEventListener('fullscreenchange', sync);
    video?.addEventListener('webkitbeginfullscreen', sync);
    video?.addEventListener('webkitendfullscreen', sync);
    video?.addEventListener('loadedmetadata', sync);
    return () => {
      ++requests.version;
      requests.busy = false;
      document.removeEventListener('fullscreenchange', sync);
      video?.removeEventListener('webkitbeginfullscreen', sync);
      video?.removeEventListener('webkitendfullscreen', sync);
      video?.removeEventListener('loadedmetadata', sync);
      if (element && document.fullscreenElement === element) void document.exitFullscreen?.().catch(() => {});
      if (video?.webkitDisplayingFullscreen) {
        try { video.webkitExitFullscreen?.(); } catch { /* Native controls may already have closed. */ }
      }
    };
  }, [stream.id, stream.track, requests]);

  useEffect(() => {
    if (!expanded || fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.fullscreenElement) {
        event.preventDefault();
        setExpanded(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [expanded, fullscreen]);

  const toggleFullscreen = async () => {
    const element = containerRef.current;
    const video = element?.querySelector<NativeFullscreenVideo>('video');
    if (!element || requests.busy) return;
    const request = ++requests.version;
    requests.busy = true;
    setFullscreenError(null);
    try {
      if (document.fullscreenElement === element) await document.exitFullscreen();
      else if (video?.webkitDisplayingFullscreen) video.webkitExitFullscreen?.();
      else if (element.requestFullscreen && document.fullscreenEnabled !== false) {
        setMinimized(false);
        await element.requestFullscreen();
      } else if (video?.webkitEnterFullscreen) {
        setMinimized(false);
        video.webkitEnterFullscreen();
      } else throw new Error('Fullscreen unavailable.');
      if (request !== requests.version || !element.isConnected) {
        if (document.fullscreenElement === element) await document.exitFullscreen();
        return;
      }
      setFullscreen(document.fullscreenElement === element || Boolean(video?.webkitDisplayingFullscreen));
    } catch {
      if (request === requests.version) {
        setFullscreen(false);
        setFullscreenError('Fullscreen could not be opened. Voice stays connected.');
      }
    } finally {
      if (request === requests.version) requests.busy = false;
    }
  };

  const handleMinimize = () => {
    setFullscreenError(null);
    setExpanded(false);
    setMinimized((prev) => !prev);
    if (document.fullscreenElement === containerRef.current) {
      ++requests.version;
      requests.busy = false;
      setFullscreen(false);
      void document.exitFullscreen?.().catch(() => {});
    }
  };

  const handleExpand = () => {
    setFullscreenError(null);
    setMinimized(false);
    setExpanded((prev) => !prev);
  };

  const viewMode = minimized ? 'minimized' : fullscreen ? 'fullscreen' : expanded ? 'expanded' : 'normal';
  const modeClass = minimized ? 'is-minimized' : fullscreen ? 'is-fullscreen' : expanded ? 'is-expanded' : '';

  return (
    <section
      ref={containerRef}
      className={`voice-screen-viewer ${modeClass}`.trim()}
      data-stream-id={stream.id}
      data-view-mode={viewMode}
      data-zoom={String(zoom)}
      data-fit={zoom === 1 ? 'contain' : 'zoomed'}
      aria-label={`${stream.participantName}'s screen share viewer`}
    >
      <header className="voice-screen-viewer-header">
        <div className="voice-screen-viewer-title">
          <strong>{stream.participantName}</strong>
          <span className="voice-screen-badge">Screen share</span>
        </div>
        <div className="voice-screen-viewer-actions" role="group" aria-label="Stream viewer controls">
          <button
            type="button"
            className="voice-viewer-icon-btn"
            aria-label="Zoom out stream"
            title="Zoom out"
            disabled={minimized || zoomIndex <= 0}
            onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
          >
            <ZoomOut size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="voice-viewer-zoom-btn"
            aria-label="Fit stream to screen"
            title="Fit to screen (100%)"
            disabled={minimized || zoomIndex === 2}
            onClick={() => setZoomIndex(2)}
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            className="voice-viewer-icon-btn"
            aria-label="Zoom in stream"
            title="Zoom in"
            disabled={minimized || zoomIndex >= ZOOM_STEPS.length - 1}
            onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
          >
            <ZoomIn size={15} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="voice-viewer-icon-btn"
            aria-label={minimized ? 'Restore stream viewer' : 'Minimize stream viewer'}
            aria-expanded={!minimized}
            title={minimized ? 'Restore stream viewer' : 'Minimize stream viewer'}
            onClick={handleMinimize}
          >
            {minimized ? <Maximize2 size={15} aria-hidden="true" /> : <Minimize2 size={15} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="voice-viewer-icon-btn"
            aria-label={expanded ? 'Restore stream viewer size' : 'Expand stream viewer'}
            aria-expanded={expanded}
            title={expanded ? 'Restore viewer size' : 'Expand viewer'}
            onClick={handleExpand}
          >
            {expanded ? <Shrink size={15} aria-hidden="true" /> : <Expand size={15} aria-hidden="true" />}
          </button>
          <button
            type="button"
            className="voice-viewer-icon-btn"
            aria-label={fullscreen ? 'Exit stream fullscreen' : 'Fullscreen stream'}
            aria-pressed={fullscreen}
            disabled={!fullscreenSupported && !fullscreen}
            title={fullscreen ? 'Exit fullscreen' : fullscreenSupported ? 'Fullscreen stream' : 'Fullscreen unavailable in this browser'}
            onClick={() => void toggleFullscreen()}
          >
            {fullscreen ? <Minimize size={15} aria-hidden="true" /> : <Maximize size={15} aria-hidden="true" />}
          </button>
          <Button
            size="sm"
            variant="danger"
            aria-label="Stop watching stream"
            leadingIcon={<MonitorOff size={14} aria-hidden="true" />}
            onClick={onStopWatching}
          >
            Stop watching
          </Button>
        </div>
      </header>
      {fullscreenError && <p className="voice-device-error" role="alert">{fullscreenError}</p>}
      {!minimized && (
        <div className="voice-screen-viewport">
          {stream.track ? (
            <div className="voice-screen-zoom-surface" style={{ width: `${zoom * 100}%`, height: `${zoom * 100}%` }}>
              <VoiceVideo
                track={stream.track}
                local={false}
                label={`${stream.participantName}'s shared screen`}
                onPlaybackState={onPlaybackState}
              />
            </div>
          ) : (
            <p className="voice-screen-loading" role="status">Connecting to {stream.participantName}’s stream…</p>
          )}
          {stream.track && videoState === 'error' && (
            <p className="voice-device-error" role="alert">Screen stream playback unavailable. Voice stays connected.</p>
          )}
        </div>
      )}
    </section>
  );
}
