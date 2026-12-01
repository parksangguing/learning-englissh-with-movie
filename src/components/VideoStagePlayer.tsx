import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { MasterTimeline, renderFrameAtTime } from '../lib/clipRenderer';
import { ThreeFilmDirector } from '../lib/threeFilmScene';
import { SceneConfig } from '../types';

interface VideoStagePlayerProps {
  timeline: MasterTimeline;
  scene: SceneConfig;
  creatorName?: string;
  onTimeUpdate?: (timeSec: number, activeBeatNumber: number) => void;
}

function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function VideoStagePlayer({
  timeline,
  scene,
  creatorName = 'Jae Yun Park',
  onTimeUpdate,
}: VideoStagePlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const directorRef = useRef<ThreeFilmDirector | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const rafRef = useRef<number>(0);
  const playStartWallRef = useRef<number>(0);
  const offsetAtPlayRef = useRef<number>(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  const stopAudioNodes = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // ignore already stopped
      }
    }
    activeSourcesRef.current = [];
  }, []);

  const drawAt = useCallback(
    (sec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderFrameAtTime(
        ctx,
        canvas.width,
        canvas.height,
        timeline,
        scene,
        sec,
        creatorName,
        directorRef.current
      );
      const beat =
        timeline.beats.find((b) => sec >= b.startSec && sec < b.endSec) ??
        timeline.beats[timeline.beats.length - 1];
      onTimeUpdate?.(sec, beat?.beat.beatNumber ?? 1);
    },
    [timeline, scene, creatorName, onTimeUpdate]
  );

  // Initialize Three.js 3D film director when scene config changes
  useEffect(() => {
    const director = new ThreeFilmDirector(scene, 1280, 720);
    directorRef.current = director;
    drawAt(currentTimeSec);
    return () => {
      director.dispose();
      if (directorRef.current === director) {
        directorRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);

  // Render initial/updated frame when paused
  useEffect(() => {
    if (!isPlaying) {
      drawAt(currentTimeSec);
    }
  }, [drawAt, isPlaying, currentTimeSec]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      stopAudioNodes();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stopAudioNodes]);

  const startPlaybackFrom = useCallback(
    async (startSec: number) => {
      cancelAnimationFrame(rafRef.current);
      stopAudioNodes();

      const clampedStart =
        startSec >= timeline.totalDurationSec - 0.05 ? 0 : Math.max(0, startSec);

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

      if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
        audioCtxRef.current = new AudioCtx();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const nowAudio = ctx.currentTime + 0.04;
      const scheduled: AudioBufferSourceNode[] = [];

      for (const line of timeline.lines) {
        if (line.endSec <= clampedStart) continue;
        const src = ctx.createBufferSource();
        src.buffer = line.audioBuffer;
        const rate = line.playbackRate ?? 1;
        if (rate !== 1) {
          src.playbackRate.value = rate;
        }
        src.connect(ctx.destination);

        if (line.startSec >= clampedStart) {
          const delay = line.startSec - clampedStart;
          src.start(nowAudio + delay);
        } else {
          const bufferOffset = (clampedStart - line.startSec) * rate;
          src.start(nowAudio, bufferOffset);
        }
        scheduled.push(src);
      }
      activeSourcesRef.current = scheduled;

      offsetAtPlayRef.current = clampedStart;
      playStartWallRef.current = performance.now();
      setIsPlaying(true);

      const tick = () => {
        const elapsed = (performance.now() - playStartWallRef.current) / 1000;
        const pos = offsetAtPlayRef.current + elapsed;

        if (pos >= timeline.totalDurationSec) {
          setCurrentTimeSec(timeline.totalDurationSec);
          drawAt(timeline.totalDurationSec - 0.01);
          stopAudioNodes();
          setIsPlaying(false);
          return;
        }

        setCurrentTimeSec(pos);
        drawAt(pos);
        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    },
    [timeline, drawAt, stopAudioNodes]
  );

  const pausePlayback = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    stopAudioNodes();
    setIsPlaying(false);
  }, [stopAudioNodes]);

  const togglePlay = () => {
    if (isPlaying) {
      pausePlayback();
    } else {
      startPlaybackFrom(currentTimeSec);
    }
  };

  const handleSeek = (targetSec: number) => {
    const clamped = Math.max(0, Math.min(timeline.totalDurationSec, targetSec));
    setCurrentTimeSec(clamped);
    if (isPlaying) {
      startPlaybackFrom(clamped);
    } else {
      drawAt(clamped);
    }
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-[#DCE0D6] bg-white shadow-sm">
      <div className="relative bg-[#1E2622]">
        <canvas
          ref={canvasRef}
          width={1280}
          height={720}
          onClick={togglePlay}
          className="block w-full h-auto aspect-video cursor-pointer"
        />
      </div>

      {/* Player Controls */}
      <div className="space-y-4 p-4 sm:p-5 bg-white">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-[#526058] tabular-nums w-12">
            {formatSec(currentTimeSec)}
          </span>
          <input
            type="range"
            min={0}
            max={timeline.totalDurationSec}
            step={0.05}
            value={Math.min(currentTimeSec, timeline.totalDurationSec)}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Video timeline"
            className="h-2.5 flex-1 accent-[#2D6A5B] cursor-pointer"
          />
          <span className="text-sm font-semibold text-[#526058] tabular-nums w-12 text-right">
            {formatSec(timeline.totalDurationSec)}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex min-h-[50px] min-w-[132px] items-center justify-center gap-2 rounded-2xl bg-[#2D6A5B] px-6 py-3 text-base font-bold text-white hover:bg-[#245549] transition-colors cursor-pointer"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-5 w-5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-5 w-5" />
                  <span>Play Clip</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => startPlaybackFrom(0)}
              className="inline-flex min-h-[50px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-[#FAFAF8] px-4 py-3 text-base font-semibold text-[#3A4640] hover:bg-[#EAECE5] transition-colors cursor-pointer"
            >
              <RotateCcw className="h-5 w-5" />
              <span>Replay</span>
            </button>
          </div>

          {/* Beat Jump Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {timeline.beats.map((sb) => {
              const isCurrent =
                currentTimeSec >= sb.startSec && currentTimeSec < sb.endSec;
              return (
                <button
                  key={sb.beat.id}
                  type="button"
                  onClick={() => startPlaybackFrom(sb.startSec)}
                  className={`min-h-[42px] rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    isCurrent
                      ? 'bg-[#2D6A5B] text-white'
                      : 'bg-[#EAECE5] text-[#3A4640] hover:bg-[#DCE0D6]'
                  }`}
                >
                  {sb.beat.beatNumber}. {sb.beat.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
