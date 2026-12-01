import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Edit3,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import {
  countStoryboardWords,
  getMatchedExpressions,
  splitWithExpressionHighlights,
} from '../lib/subtitleUtils';
import { ExpressionItem, SceneConfig, StoryboardBeat } from '../types';

interface ScreenStoryboardProps {
  beats: StoryboardBeat[];
  expressions: ExpressionItem[];
  scene: SceneConfig;
  regeneratingBeatNumber: number | null;
  errorMessage: string | null;
  cooldownNotice?: string | null;
  onUpdateBeat: (beatNumber: 1 | 2 | 3 | 4, updated: StoryboardBeat) => void;
  onRegenerateBeat: (beatNumber: 1 | 2 | 3 | 4) => void;
  onBack: () => void;
  onNext: () => void;
}

function HighlightedText({
  text,
  expressions,
}: {
  text: string;
  expressions: ExpressionItem[];
}) {
  const segments = splitWithExpressionHighlights(text, expressions);
  return (
    <>
      {segments.map((seg, idx) =>
        seg.matchedExpression ? (
          <mark
            key={idx}
            title={`${seg.matchedExpression.korean} (${seg.matchedExpression.movie})`}
            className="rounded-md bg-[#F9E3D8] px-1.5 py-0.5 font-bold text-[#8A3B1E] underline decoration-[#C46D4E]/60 decoration-2 underline-offset-4"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={idx}>{seg.text}</span>
        )
      )}
    </>
  );
}

export default function ScreenStoryboard({
  beats,
  expressions,
  scene,
  regeneratingBeatNumber,
  errorMessage,
  cooldownNotice,
  onUpdateBeat,
  onRegenerateBeat,
  onBack,
  onNext,
}: ScreenStoryboardProps) {
  const [editingBeatNumber, setEditingBeatNumber] = useState<number | null>(null);

  const validExpressions = expressions.filter((e) => e.english.trim().length > 0);
  const totalWords = countStoryboardWords(beats);
  const wordsInRange = totalWords >= 60 && totalWords <= 70;
  const { matchedIds, missing } = getMatchedExpressions(beats, validExpressions);
  const allExpressionsUsed = missing.length === 0;

  const handleLineChange = (
    beat: StoryboardBeat,
    lineIdx: number,
    newText: string
  ) => {
    const nextLines = beat.lines.map((l, idx) =>
      idx === lineIdx ? { ...l, text: newText } : l
    );
    const nextSubtitles = [...beat.subtitles];
    nextSubtitles[lineIdx] = newText;
    onUpdateBeat(beat.beatNumber, {
      ...beat,
      lines: nextLines,
      subtitles: nextSubtitles,
    });
  };

  const handleSpeakerToggle = (beat: StoryboardBeat, lineIdx: number) => {
    const nextLines = beat.lines.map((l, idx) =>
      idx === lineIdx ? { ...l, speaker: l.speaker === 'A' ? ('B' as const) : ('A' as const) } : l
    );
    onUpdateBeat(beat.beatNumber, { ...beat, lines: nextLines });
  };

  const handleSubtitleChange = (
    beat: StoryboardBeat,
    subIdx: number,
    newSub: string
  ) => {
    const nextSubtitles = beat.subtitles.map((s, idx) =>
      idx === subIdx ? newSub : s
    );
    onUpdateBeat(beat.beatNumber, { ...beat, subtitles: nextSubtitles });
  };

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6">
        <p className="text-sm font-medium text-[#2D6A5B]">
          Step 3 of 5 · 30-Second Storyboard (4 Beats)
        </p>
        <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-[#1F2924] sm:text-4xl">
          Review, edit, or regenerate any beat
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#526058] sm:text-lg">
          Your exact movie expressions are highlighted below. Keep the total script between 60 and 70 words for a natural 30-second pace.
        </p>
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
          className="mb-6 rounded-2xl border border-[#E6C5B8] bg-[#FCF3EE] p-4 text-base font-medium text-[#7E3820]"
        >
          {errorMessage}
        </div>
      )}

      {/* Word Count & Exact Expression Checklist Bar */}
      <div className="mb-6 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div
          className={`flex items-center gap-3.5 rounded-2xl border p-4 sm:p-5 ${
            wordsInRange
              ? 'border-[#C6DDD4] bg-[#EDF5F1] text-[#205144]'
              : 'border-[#E6C5B8] bg-[#FCF3EE] text-[#7E3820]'
          }`}
        >
          {wordsInRange ? (
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#2D6A5B]" />
          ) : (
            <AlertTriangle className="h-6 w-6 shrink-0 text-[#C46D4E]" />
          )}
          <div>
            <p className="text-base font-bold tabular-nums">
              Total Spoken Words: {totalWords} / 60–70 words
            </p>
            <p className="text-sm opacity-90">
              {wordsInRange
                ? 'Ideal pacing for a 30-second film.'
                : totalWords < 60
                ? `Add about ${60 - totalWords} more words so the clip fills 30 seconds.`
                : `Trim about ${totalWords - 70} words so it fits comfortably in 30 seconds.`}
            </p>
          </div>
        </div>

        <div
          className={`flex items-center gap-3.5 rounded-2xl border p-4 sm:p-5 ${
            allExpressionsUsed
              ? 'border-[#C6DDD4] bg-[#EDF5F1] text-[#205144]'
              : 'border-[#E6C5B8] bg-[#FCF3EE] text-[#7E3820]'
          }`}
        >
          {allExpressionsUsed ? (
            <CheckCircle2 className="h-6 w-6 shrink-0 text-[#2D6A5B]" />
          ) : (
            <AlertTriangle className="h-6 w-6 shrink-0 text-[#C46D4E]" />
          )}
          <div>
            <p className="text-base font-bold tabular-nums">
              Exact Expressions Used: {matchedIds.length} / {validExpressions.length}
            </p>
            <p className="text-sm opacity-90">
              {allExpressionsUsed
                ? 'Every expression appears word-for-word in lines and subtitles.'
                : `Missing exact match: "${missing[0]?.english}"`}
            </p>
          </div>
        </div>
      </div>

      {/* 4 Storyboard Beat Cards */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {beats.map((beat) => {
          const isEditing = editingBeatNumber === beat.beatNumber;
          const isRegenerating = regeneratingBeatNumber === beat.beatNumber;

          return (
            <article
              key={beat.id}
              className="flex flex-col justify-between rounded-2xl border border-[#DCE0D6] bg-white p-5 sm:p-6 shadow-xs"
            >
              <div>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF0EA] pb-3.5">
                  <div>
                    <span className="text-sm font-semibold text-[#2D6A5B] tabular-nums">
                      Beat {beat.beatNumber} · {beat.timeRange}
                    </span>
                    <h2 className="font-display text-2xl font-bold text-[#1F2924]">
                      {beat.label}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingBeatNumber(isEditing ? null : beat.beatNumber)
                      }
                      className={`inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border px-3.5 py-2 text-sm font-semibold transition-colors cursor-pointer ${
                        isEditing
                          ? 'border-[#2D6A5B] bg-[#2D6A5B] text-white'
                          : 'border-[#DCE0D6] bg-[#FAFAF8] text-[#3A4640] hover:bg-[#EAECE5]'
                      }`}
                    >
                      <Edit3 className="h-4 w-4" />
                      <span>{isEditing ? 'Done' : 'Edit'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={regeneratingBeatNumber !== null}
                      onClick={() => onRegenerateBeat(beat.beatNumber)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE0D6] bg-white px-3.5 py-2 text-sm font-semibold text-[#2D6A5B] hover:bg-[#EDF5F1] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {isRegenerating ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <RefreshCw className="h-4 w-4" />
                      )}
                      <span>Regenerate</span>
                    </button>
                  </div>
                </div>

                {/* Scene Description */}
                <div className="mb-4">
                  <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[#66756D]">
                    Scene Description
                  </p>
                  {isEditing ? (
                    <textarea
                      rows={2}
                      value={beat.sceneDescription}
                      onChange={(e) =>
                        onUpdateBeat(beat.beatNumber, {
                          ...beat,
                          sceneDescription: e.target.value,
                        })
                      }
                      className="w-full rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] p-3 text-base text-[#1F2924]"
                    />
                  ) : (
                    <p className="text-base leading-relaxed text-[#3A4640]">
                      {beat.sceneDescription}
                    </p>
                  )}
                </div>

                {/* English Lines */}
                <div className="mb-4">
                  <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[#66756D]">
                    English Lines
                  </p>
                  <div className="space-y-2.5">
                    {beat.lines.map((line, lIdx) => {
                      const charSpec = line.speaker === 'A' ? scene.charA : scene.charB;
                      return (
                        <div
                          key={line.id}
                          className="rounded-xl border border-[#E8EBE3] bg-[#FAFAF8] p-3.5"
                        >
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <span
                              className="text-sm font-bold"
                              style={{ color: charSpec.outfitColor }}
                            >
                              {charSpec.name} ({line.speaker})
                            </span>
                            {isEditing && (
                              <button
                                type="button"
                                onClick={() => handleSpeakerToggle(beat, lIdx)}
                                className="text-xs font-semibold text-[#2D6A5B] underline cursor-pointer"
                              >
                                Switch to {line.speaker === 'A' ? 'B' : 'A'}
                              </button>
                            )}
                          </div>
                          {isEditing ? (
                            <input
                              type="text"
                              value={line.text}
                              onChange={(e) =>
                                handleLineChange(beat, lIdx, e.target.value)
                              }
                              className="w-full min-h-[42px] rounded-lg border border-[#DCE0D6] bg-white px-3 py-2 text-base text-[#1F2924]"
                            />
                          ) : (
                            <p className="text-base leading-relaxed text-[#1F2924]">
                              <HighlightedText
                                text={line.text}
                                expressions={validExpressions}
                              />
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Subtitles */}
                <div>
                  <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[#66756D]">
                    Burned-In Subtitles (Word-for-Word)
                  </p>
                  <div className="space-y-2 rounded-xl bg-[#25312B] p-3.5 text-white">
                    {beat.subtitles.map((sub, sIdx) =>
                      isEditing ? (
                        <input
                          key={sIdx}
                          type="text"
                          value={sub}
                          onChange={(e) =>
                            handleSubtitleChange(beat, sIdx, e.target.value)
                          }
                          className="w-full min-h-[40px] rounded-lg border border-[#475950] bg-[#1B2420] px-3 py-1.5 text-sm font-semibold text-white"
                        />
                      ) : (
                        <p key={sIdx} className="text-sm font-bold leading-snug">
                          {sub}
                        </p>
                      )
                    )}
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Bottom Thumb-Zone Navigation */}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-white px-6 py-3.5 text-base font-semibold text-[#3A4640] hover:bg-[#EAECE5] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Back to Scene</span>
        </button>

        <button
          type="button"
          onClick={onNext}
          className="inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl bg-[#2D6A5B] px-8 py-4 text-lg font-bold text-white hover:bg-[#245549] shadow-sm transition-all cursor-pointer active:scale-[0.99] whitespace-nowrap"
        >
          <span>Next: Generate 30s Video</span>
          <ArrowRight className="h-5 w-5" />
        </button>
      </div>
    </section>
  );
}
