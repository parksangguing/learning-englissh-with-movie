import { RotateCcw } from 'lucide-react';
import { ScreenStep } from '../types';

interface TopStepperProps {
  currentStep: ScreenStep;
  maxReachedStep: ScreenStep;
  onSelectStep: (step: ScreenStep) => void;
  onResetAll: () => void;
}

const STEPS: Array<{ step: ScreenStep; label: string }> = [
  { step: 1, label: 'Expressions' },
  { step: 2, label: 'Scene' },
  { step: 3, label: 'Storyboard' },
  { step: 4, label: 'Video' },
  { step: 5, label: 'Final' },
];

export default function TopStepper({
  currentStep,
  maxReachedStep,
  onSelectStep,
  onResetAll,
}: TopStepperProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#DCE0D6] bg-[#F5F6F2]/92 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectStep(1)}
          className="font-display text-xl font-bold tracking-tight text-[#1F2924] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Let&apos;s Make Movie!
        </button>

        <nav
          aria-label="Creation steps"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {STEPS.map((item) => {
            const isActive = currentStep === item.step;
            const isReachable = item.step <= maxReachedStep;
            return (
              <button
                key={item.step}
                type="button"
                disabled={!isReachable}
                onClick={() => isReachable && onSelectStep(item.step)}
                className={`whitespace-nowrap shrink-0 py-1.5 transition-colors border-b-2 ${
                  isActive
                    ? 'border-[#2D6A5B] text-[#1F2924] font-semibold'
                    : isReachable
                    ? 'border-transparent text-[#526058] hover:text-[#1F2924] cursor-pointer'
                    : 'border-transparent text-[#9BA69F] cursor-not-allowed'
                }`}
              >
                {item.step}. {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <span className="md:hidden text-sm font-semibold text-[#2D6A5B] tabular-nums whitespace-nowrap">
            Step {currentStep} / 5
          </span>
          <button
            type="button"
            onClick={onResetAll}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#DCE0D6] bg-white px-3.5 py-2 text-sm font-medium text-[#3A4640] hover:bg-[#EAECE5] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Compact mobile horizontal step strip */}
      <div className="flex md:hidden items-center justify-between border-t border-[#E6E9E0] px-4 py-1.5 text-xs font-medium overflow-x-auto gap-3">
        {STEPS.map((item) => {
          const isActive = currentStep === item.step;
          const isReachable = item.step <= maxReachedStep;
          return (
            <button
              key={item.step}
              type="button"
              disabled={!isReachable}
              onClick={() => isReachable && onSelectStep(item.step)}
              className={`whitespace-nowrap shrink-0 px-1 py-1 ${
                isActive
                  ? 'text-[#2D6A5B] font-bold underline underline-offset-4'
                  : isReachable
                  ? 'text-[#526058]'
                  : 'text-[#A6B0AA]'
              }`}
            >
              {item.step}. {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
