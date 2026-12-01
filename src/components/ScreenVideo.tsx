import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import { MasterTimeline } from '../lib/clipRenderer';
import {
  BeatMediaClip,
  ExpressionItem,
  SceneConfig,
  StoryboardBeat,
} from '../types';
import VideoStagePlayer from './VideoStagePlayer';

interface ScreenVideoProps {
  beats: StoryboardBeat[];
  expressions: ExpressionItem[];
  scene: SceneConfig;
  clips: BeatMediaClip[];
  timeline: MasterTimeline | null;
  isGeneratingClips: boolean;
  retryingBeatNumber?: number | null;
  errorMessage: string | null;
  cooldownNotice?: string | null;
  onGenerateAllClips: () => void;
  onRetryBeatClip: (beatNumber: 1 | 2 | 3 | 4) => void;
  onBack: () => void;
  onNext: () => void;
}

export default function ScreenVideo({
  beats,
  expressions,
  scene,
  clips,
  timeline,
  isGeneratingClips,
  retryingBeatNumber = null,
  errorMessage,
  cooldownNotice,
  onGenerateAllClips,
  onRetryBeatClip,
  onBack,
  onNext,
}: ScreenVideoProps) {
  const [activeBeatNumber, setActiveBeatNumber] = useState<number>(1);
  const allReady = timeline !== null && clips.every((c) => c.status === 'ready');
  const hasFailedClips = clips.some((c) => c.status === 'error');
  const anyBusy = isGeneratingClips || retryingBeatNumber !== null;

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-[#2D6A5B]">
            Step 4 of 5 · 4-Clip Assembly & English Voice
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-[#1F2924] sm:text-4xl">
            Watch your 4 beat clips as one 30-second video
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#526058] sm:text-lg">
            Each beat is rendered in your chosen style with consistent characters, natural English voice, and word-for-word burned-in subtitles.
          </p>
        </div>

        <button
          type="button"
          disabled={anyBusy}
          onClick={onGenerateAllClips}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-white px-5 py-3 text-base font-semibold text-[#2D6A5B] hover:bg-[#EAECE5] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {anyBusy ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <RefreshCw className="h-5 w-5" />
          )}
          <span>
            {allReady
              ? 'Regenerate Voice Clips'
              : hasFailedClips
              ? 'Retry Remaining Clips'
              : 'Generate Clips'}
          </span>
        </button>
      </div>

      {cooldownNotice && (
        <div
          role="status"
          aria-live="polite"
          className="mb-6 flex items-center gap-3 rounded-2xl border border-[#C6DDD4] bg-[#EDF5F1] p-4 text-base font-medium text-[#205144]"
        >
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#2D6A5B]" />
          <span>{cooldownNotice}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3 rounded-2xl border border-[#E6C5B8] bg-[#FCF3EE] p-4 text-base font-medium text-[#7E3820]"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#C46D4E]" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* 4 Beat Clip Status Cards */}
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {beats.map((beat) => {
          const clip = clips.find((c) => c.beatNumber === beat.beatNumber);
          const isCurrent = allReady && activeBeatNumber === beat.beatNumber;
          const isRetryingThis = retryingBeatNumber === beat.beatNumber;
          const isError = clip?.status === 'error';
          return (
            <div
              key={beat.id}
              className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                isError
                  ? 'border-[#E6C5B8] bg-[#FCF3EE]'
                  : isCurrent
                  ? 'border-[#2D6A5B] bg-[#EDF5F1]'
                  : 'border-[#DCE0D6] bg-white'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#526058] tabular-nums">
                    Clip {beat.beatNumber} · {beat.timeRange}
                  </span>
                  {clip?.status === 'generating' && (
                    <Loader2 className="h-4 w-4 animate-spin text-[#2D6A5B]" />
                  )}
                  {clip?.status === 'ready' && (
                    <CheckCircle2 className="h-4 w-4 text-[#2D6A5B]" />
                  )}
                  {isError && (
                    <AlertTriangle className="h-4 w-4 text-[#C46D4E]" />
                  )}
                </div>
                <p className="font-display mt-1 text-lg font-bold text-[#1F2924]">
                  {beat.label}
                </p>
                <p className={`mt-0.5 text-xs ${isError ? 'text-[#7E3820] break-words' : 'text-[#526058]'}`}>
                  {clip?.status === 'generating'
                    ? 'Synthesizing voice...'
                    : clip?.status === 'ready'
                    ? 'Voice & visuals ready'
                    : isError
                    ? clip?.errorMessage || 'Retry needed'
                    : 'Queued'}
                </p>
              </div>

              {isError && (
                <button
                  type="button"
                  disabled={anyBusy}
                  onClick={() => onRetryBeatClip(beat.beatNumber)}
                  className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#D8A592] bg-white px-3 py-2 text-sm font-semibold text-[#8A3B1E] hover:bg-[#F9EAE3] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {isRetryingThis ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <RefreshCw className="h-4 w-4" />
                  )}
                  <span>Retry Clip {beat.beatNumber}</span>
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Main Video Stage or Generating State */}
      {timeline && allReady ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <VideoStagePlayer
              timeline={timeline}
              scene={scene}
              onTimeUpdate={(_sec, beatNum) => setActiveBeatNumber(beatNum)}
            />
          </div>

          <aside className="rounded-3xl border border-[#DCE0D6] bg-white p-5 sm:p-6 lg:col-span-4">
            <div className="mb-4 flex items-center gap-2">
              <Volume2 className="h-5 w-5 text-[#2D6A5B]" />
              <h2 className="font-display text-xl font-bold text-[#1F2924]">
                Study Expressions
              </h2>
            </div>
            <div className="space-y-3.5">
              {expressions
                .filter((e) => e.english.trim().length > 0)
                .map((exp, idx) => (
                  <div
                    key={exp.id}
                    className="rounded-2xl border border-[#E8EBE3] bg-[#FAFAF8] p-3.5"
                  >
                    <p className="text-xs font-semibold text-[#2D6A5B]">
                      {idx + 1}. {exp.movie || 'Movie'}
                    </p>
                    <p className="mt-1 text-base font-bold text-[#1F2924]">
                      {exp.english}
                    </p>
                    {exp.korean && (
                      <p className="mt-0.5 text-sm text-[#526058]">{exp.korean}</p>
                    )}
                  </div>
                ))}
            </div>
          </aside>
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-[#DCE0D6] bg-white px-6 py-16 text-center">
          {anyBusy ? (
            <>
              <Loader2 className="h-10 w-10 animate-spin text-[#2D6A5B]" />
              <h2 className="font-display mt-4 text-2xl font-bold text-[#1F2924]">
                {cooldownNotice
                  ? 'Pausing briefly for free-tier API quota...'
                  : retryingBeatNumber !== null
                  ? `Regenerating Clip ${retryingBeatNumber}...`
                  : 'Generating English voice clips for all 4 beats...'}
              </h2>
              <p className="mt-2 max-w-md text-base text-[#526058]">
                {cooldownNotice
                  ? cooldownNotice
                  : `Matching ${scene.charA.name} and ${scene.charB.name}'s voices with word-for-word subtitles.`}
              </p>
            </>
          ) : (
            <>
              <h2 className="font-display text-2xl font-bold text-[#1F2924]">
                {hasFailedClips
                  ? 'One or more clips need a retry'
                  : 'Ready to render your 4 beat clips'}
              </h2>
              <p className="mt-2 max-w-md text-base text-[#526058]">
                {hasFailedClips
                  ? 'Click Retry on any failed clip above, or tap below to retry remaining clips.'
                  : 'Tap the button below to synthesize natural English voices and play the 30-second animated film.'}
              </p>
              <button
                type="button"
                onClick={onGenerateAllClips}
                className="mt-6 inline-flex min-h-[54px] items-center justify-center rounded-2xl bg-[#2D6A5B] px-8 py-3.5 text-lg font-bold text-white hover:bg-[#245549] cursor-pointer"
              >
                {hasFailedClips ? 'Retry Remaining Clips' : 'Generate 4 Beat Clips'}
              </button>
            </>
          )}
        </div>
      )}

      {/* Bottom Navigation */}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-white px-6 py-3.5 text-base font-semibold text-[#3A4640] hover:bg-[#EAECE5] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Back to Storyboard</span>
        </button>

        <button
          type="button"
          disabled={!allReady}
          onClick={onNext}
          className={`inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl px-8 py-4 text-lg font-bold transition-all whitespace-nowrap ${
            allReady
              ? 'bg-[#2D6A5B] text-white hover:bg-[#245549] shadow-sm cursor-pointer active:scale-[0.99]'
              : 'bg-[#DCE0D6] text-[#7D8781] cursor-not-allowed'
          }`}
        >
          <span>Next: Final & Download</span>
          <ArrowRight className="h-5 w-5" />
        </button>
      </div>
    </section>
  );
}
