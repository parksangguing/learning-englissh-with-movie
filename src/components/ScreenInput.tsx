import { AlertTriangle, ArrowRight, CheckCircle2, FileText, Plus, Trash2 } from 'lucide-react';
import { ExpressionItem } from '../types';

interface ScreenInputProps {
  expressions: ExpressionItem[];
  onChangeExpressions: (next: ExpressionItem[]) => void;
  userScript: string;
  useUserScript: boolean;
  onChangeUserScript: (script: string) => void;
  onToggleUseUserScript: (use: boolean) => void;
  onLoadSample: () => void;
  onNext: () => void;
}

export default function ScreenInput({
  expressions,
  onChangeExpressions,
  userScript,
  useUserScript,
  onChangeUserScript,
  onToggleUseUserScript,
  onLoadSample,
  onNext,
}: ScreenInputProps) {
  const filledExpressions = expressions.filter((e) => e.english.trim().length > 0);
  const uniqueMovies = Array.from(
    new Set(
      filledExpressions
        .map((e) => e.movie.trim().toLowerCase())
        .filter((m) => m.length > 0)
    )
  );

  const hasEnoughExpressions = filledExpressions.length >= 5;
  const hasMultipleMovies = uniqueMovies.length >= 2;
  const isValid = hasEnoughExpressions && hasMultipleMovies;

  const updateRow = (id: string, field: keyof ExpressionItem, value: string) => {
    onChangeExpressions(
      expressions.map((item) => (item.id === id ? { ...item, [field]: value } : item))
    );
  };

  const addRow = () => {
    onChangeExpressions([
      ...expressions,
      {
        id: `exp-${Date.now()}`,
        english: '',
        korean: '',
        movie: '',
      },
    ]);
  };

  const removeRow = (id: string) => {
    onChangeExpressions(expressions.filter((item) => item.id !== id));
  };

  return (
    <section className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-medium text-[#2D6A5B]">
            Step 1 of 5 · Movie Expression Notebook
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-[#1F2924] sm:text-4xl">
            Collect your movie English expressions
          </h1>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#526058] sm:text-lg">
            Add at least 5 expressions from 2 or more movies. We will turn them into a 30-second animated short clip with English voice and subtitles.
          </p>
        </div>

        <button
          type="button"
          onClick={onLoadSample}
          className="inline-flex min-h-[48px] items-center justify-center rounded-2xl border border-[#DCE0D6] bg-white px-5 py-3 text-base font-semibold text-[#2D6A5B] hover:bg-[#EAECE5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Load Sample Set
        </button>
      </div>

      {/* Explicit Validation Warning or Ready Banner */}
      {!isValid ? (
        <div
          role="alert"
          className="mb-6 flex items-start gap-3.5 rounded-2xl border border-[#E6C5B8] bg-[#FCF3EE] p-4 sm:p-5 text-[#7E3820]"
        >
          <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-[#C46D4E]" />
          <div className="text-base leading-relaxed">
            <p className="font-bold">Before moving to Scene Setup:</p>
            <ul className="mt-1 list-disc pl-5 space-y-1">
              {!hasEnoughExpressions && (
                <li>
                  Please enter at least <strong>5 English expressions</strong> (currently{' '}
                  <span className="tabular-nums font-semibold">{filledExpressions.length}</span>).
                </li>
              )}
              {!hasMultipleMovies && (
                <li>
                  Please include expressions from at least <strong>2 different movies</strong>{' '}
                  (currently{' '}
                  <span className="tabular-nums font-semibold">{uniqueMovies.length}</span> movie).
                </li>
              )}
            </ul>
          </div>
        </div>
      ) : (
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-[#C6DDD4] bg-[#EDF5F1] px-5 py-4 text-[#205144]">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-[#2D6A5B]" />
          <p className="text-base font-medium">
            Ready to go · <span className="tabular-nums font-bold">{filledExpressions.length}</span> expressions from{' '}
            <span className="tabular-nums font-bold">{uniqueMovies.length}</span> movies
          </p>
        </div>
      )}

      {/* Expressions List */}
      <div className="space-y-4">
        {expressions.map((item, idx) => (
          <div
            key={item.id}
            className="rounded-2xl border border-[#DCE0D6] bg-white p-4 sm:p-5 shadow-xs"
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#526058] tabular-nums">
                Expression {idx + 1}
              </span>
              {expressions.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeRow(item.id)}
                  aria-label={`Remove expression ${idx + 1}`}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#7A847E] hover:bg-[#FCF3EE] hover:text-[#B44A2B] transition-colors cursor-pointer"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <label className="mb-1.5 block text-sm font-semibold text-[#3A4640]">
                  English Expression
                </label>
                <input
                  type="text"
                  value={item.english}
                  onChange={(e) => updateRow(item.id, 'english', e.target.value)}
                  placeholder="e.g., Think about the long run."
                  className="w-full min-h-[48px] rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] px-4 py-3 text-base font-medium text-[#1F2924] placeholder:text-[#9AA59F] focus:border-[#2D6A5B] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="lg:col-span-4">
                <label className="mb-1.5 block text-sm font-semibold text-[#3A4640]">
                  Korean Meaning (한국어 뜻)
                </label>
                <input
                  type="text"
                  value={item.korean}
                  onChange={(e) => updateRow(item.id, 'korean', e.target.value)}
                  placeholder="e.g., 장기적으로 생각해봐"
                  className="w-full min-h-[48px] rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] px-4 py-3 text-base text-[#1F2924] placeholder:text-[#9AA59F] focus:border-[#2D6A5B] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="lg:col-span-3">
                <label className="mb-1.5 block text-sm font-semibold text-[#3A4640]">
                  Movie Title (영화)
                </label>
                <input
                  type="text"
                  value={item.movie}
                  onChange={(e) => updateRow(item.id, 'movie', e.target.value)}
                  placeholder="e.g., MINARI"
                  className="w-full min-h-[48px] rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] px-4 py-3 text-base text-[#1F2924] placeholder:text-[#9AA59F] focus:border-[#2D6A5B] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <button
          type="button"
          onClick={addRow}
          className="inline-flex w-full sm:w-auto min-h-[50px] items-center justify-center gap-2 rounded-2xl border border-dashed border-[#A7B8AE] bg-[#EAECE5]/60 px-6 py-3 text-base font-semibold text-[#2D6A5B] hover:bg-[#EAECE5] transition-colors cursor-pointer"
        >
          <Plus className="h-5 w-5" />
          <span>Add Another Expression</span>
        </button>
      </div>

      {/* Optional Own Script Draft Box */}
      <div className="mt-8 rounded-2xl border border-[#DCE0D6] bg-white p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <FileText className="mt-0.5 h-5 w-5 shrink-0 text-[#2D6A5B]" />
            <div>
              <h2 className="font-display text-lg font-bold text-[#1F2924]">
                My Script Draft (Optional)
              </h2>
              <p className="text-sm text-[#526058]">
                Turn this on to keep your exact dialogue lines, or turn it off to let AI write a fresh dialogue.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={useUserScript}
            onClick={() => onToggleUseUserScript(!useUserScript)}
            className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              useUserScript
                ? 'bg-[#2D6A5B] text-white'
                : 'bg-[#EAECE5] text-[#3A4640] hover:bg-[#DCE0D6]'
            }`}
          >
            {useUserScript ? 'Using My Script' : 'AI Writes Fresh Script'}
          </button>
        </div>

        {useUserScript && (
          <textarea
            value={userScript}
            onChange={(e) => onChangeUserScript(e.target.value)}
            rows={6}
            className="mt-4 w-full rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] p-4 text-base leading-relaxed text-[#1F2924] focus:border-[#2D6A5B] focus:bg-white focus:outline-none"
            placeholder="A: I feel so suffocated living out here.&#10;B: Think about the long run."
          />
        )}
      </div>

      {/* Big Primary Action Button */}
      <div className="mt-8 flex justify-end">
        <button
          type="button"
          disabled={!isValid}
          onClick={onNext}
          className={`inline-flex w-full sm:w-auto min-h-[56px] items-center justify-center gap-2.5 rounded-2xl px-8 py-4 text-lg font-bold transition-all whitespace-nowrap ${
            isValid
              ? 'bg-[#2D6A5B] text-white hover:bg-[#245549] shadow-sm cursor-pointer active:scale-[0.99]'
              : 'bg-[#DCE0D6] text-[#7D8781] cursor-not-allowed'
          }`}
        >
          <span>Next: Scene & Style</span>
          <ArrowRight className="h-5 w-5" />
        </button>
      </div>
    </section>
  );
}
