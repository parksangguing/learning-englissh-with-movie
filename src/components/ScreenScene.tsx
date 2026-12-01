import { ArrowLeft, ArrowRight, Check, Loader2, MapPin, Sparkles, Users } from 'lucide-react';
import {
  OUTFIT_PRESETS,
  PLACE_SUGGESTIONS,
  SITUATION_SUGGESTIONS,
  STYLE_OPTIONS,
} from '../data/defaultData';
import { CharacterSpec, SceneConfig, VoiceName } from '../types';

interface ScreenSceneProps {
  scene: SceneConfig;
  onChangeScene: (next: SceneConfig) => void;
  isGenerating: boolean;
  errorMessage: string | null;
  cooldownNotice?: string | null;
  onBack: () => void;
  onGenerateStoryboard: () => void;
}

const VOICES: Array<{ id: VoiceName; label: string }> = [
  { id: 'Kore', label: 'Kore (Clear Warm)' },
  { id: 'Puck', label: 'Puck (Friendly Bright)' },
  { id: 'Zephyr', label: 'Zephyr (Calm Soft)' },
  { id: 'Charon', label: 'Charon (Deep Steady)' },
  { id: 'Fenrir', label: 'Fenrir (Bold Natural)' },
];

export default function ScreenScene({
  scene,
  onChangeScene,
  isGenerating,
  errorMessage,
  cooldownNotice,
  onBack,
  onGenerateStoryboard,
}: ScreenSceneProps) {
  const updateChar = (which: 'charA' | 'charB', patch: Partial<CharacterSpec>) => {
    onChangeScene({
      ...scene,
      [which]: { ...scene[which], ...patch },
    });
  };

  const canProceed = scene.place.trim().length > 0 && scene.situation.trim().length > 0;

  return (
    <section className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-6">
        <p className="text-sm font-medium text-[#2D6A5B]">
          Step 2 of 5 · Scene, Characters & Visual Style
        </p>
        <h1 className="font-display mt-1 text-3xl font-bold tracking-tight text-[#1F2924] sm:text-4xl">
          Set the stage for your 30-second film
        </h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#526058] sm:text-lg">
          Choose the place, characters, situation, and visual style. Characters stay consistent in outfit and color across every beat.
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: Place, Situation, Characters */}
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-2xl border border-[#DCE0D6] bg-white p-5 sm:p-6 space-y-5">
            <div>
              <label className="mb-2 flex items-center gap-2 text-base font-bold text-[#1F2924]">
                <MapPin className="h-5 w-5 text-[#2D6A5B]" />
                <span>Place (장소)</span>
              </label>
              <input
                type="text"
                value={scene.place}
                onChange={(e) => onChangeScene({ ...scene, place: e.target.value })}
                placeholder="Where does this scene happen?"
                className="w-full min-h-[50px] rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] px-4 py-3 text-base text-[#1F2924] focus:border-[#2D6A5B] focus:bg-white focus:outline-none"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {PLACE_SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeScene({ ...scene, place: s })}
                    className={`min-h-[38px] rounded-xl px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                      scene.place === s
                        ? 'bg-[#2D6A5B] text-white'
                        : 'bg-[#EAECE5] text-[#3A4640] hover:bg-[#DCE0D6]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-2 flex items-center gap-2 text-base font-bold text-[#1F2924]">
                <Sparkles className="h-5 w-5 text-[#2D6A5B]" />
                <span>Situation (상황)</span>
              </label>
              <textarea
                rows={3}
                value={scene.situation}
                onChange={(e) => onChangeScene({ ...scene, situation: e.target.value })}
                placeholder="Describe what happens in this short scene (family-friendly, original characters)"
                className="w-full rounded-xl border border-[#DCE0D6] bg-[#FAFAF8] p-4 text-base leading-relaxed text-[#1F2924] focus:border-[#2D6A5B] focus:bg-white focus:outline-none"
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {SITUATION_SUGGESTIONS.map((s, idx) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeScene({ ...scene, situation: s })}
                    className={`min-h-[38px] rounded-xl px-3 py-1.5 text-sm font-medium transition-colors cursor-pointer ${
                      scene.situation === s
                        ? 'bg-[#2D6A5B] text-white'
                        : 'bg-[#EAECE5] text-[#3A4640] hover:bg-[#DCE0D6]'
                    }`}
                  >
                    Preset {idx + 1}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Characters Card */}
          <div className="rounded-2xl border border-[#DCE0D6] bg-white p-5 sm:p-6">
            <div className="mb-4 flex items-center gap-2">
              <Users className="h-5 w-5 text-[#2D6A5B]" />
              <h2 className="font-display text-xl font-bold text-[#1F2924]">
                Characters (Original & Consistent)
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              {(['charA', 'charB'] as const).map((key) => {
                const char = scene[key];
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-[#E5E8E0] bg-[#FAFAF8] p-4 space-y-3.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#2D6A5B]">
                        Speaker {char.id}
                      </span>
                      <span className="text-xs font-medium text-[#526058]">
                        {char.outfitName}
                      </span>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#526058]">
                        Name (No celebrities)
                      </label>
                      <input
                        type="text"
                        value={char.name}
                        onChange={(e) => updateChar(key, { name: e.target.value })}
                        className="w-full min-h-[44px] rounded-xl border border-[#DCE0D6] bg-white px-3.5 py-2 text-base font-semibold text-[#1F2924]"
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-[#526058]">
                        Locked Outfit Color
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {OUTFIT_PRESETS.map((preset) => {
                          const selected = char.outfitColor === preset.outfitColor;
                          return (
                            <button
                              key={preset.name}
                              type="button"
                              title={preset.name}
                              onClick={() =>
                                updateChar(key, {
                                  outfitName: preset.name,
                                  outfitColor: preset.outfitColor,
                                  accentColor: preset.accentColor,
                                })
                              }
                              className={`relative flex h-10 w-10 items-center justify-center rounded-xl border-2 transition-transform cursor-pointer ${
                                selected ? 'border-[#1F2924] scale-105' : 'border-transparent'
                              }`}
                              style={{ backgroundColor: preset.outfitColor }}
                            >
                              {selected && <Check className="h-4 w-4 text-white" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold text-[#526058]">
                        English Voice
                      </label>
                      <select
                        value={char.voice}
                        onChange={(e) =>
                          updateChar(key, { voice: e.target.value as VoiceName })
                        }
                        className="w-full min-h-[44px] rounded-xl border border-[#DCE0D6] bg-white px-3 py-2 text-sm font-medium text-[#1F2924]"
                      >
                        {VOICES.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right column: Style Menu */}
        <div className="lg:col-span-5">
          <div className="rounded-2xl border border-[#DCE0D6] bg-white p-5 sm:p-6">
            <h2 className="font-display text-xl font-bold text-[#1F2924]">
              Visual Style Menu
            </h2>
            <p className="mt-1 text-sm text-[#526058]">
              Pick the look for all 4 story beats.
            </p>

            <div className="mt-4 space-y-4">
              {STYLE_OPTIONS.map((style) => {
                const selected = scene.style === style.id;
                return (
                  <button
                    key={style.id}
                    type="button"
                    onClick={() => onChangeScene({ ...scene, style: style.id })}
                    className={`w-full overflow-hidden rounded-2xl border-2 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-[#2D6A5B] bg-[#EDF5F1]/60 shadow-sm'
                        : 'border-[#E5E8E0] bg-white hover:border-[#B6C5BD]'
                    }`}
                  >
                    <div className="relative h-32 w-full bg-[#EAECE5] overflow-hidden">
                      <img
                        src={style.imageUrl}
                        alt={style.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <div className="p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-lg font-bold text-[#1F2924]">
                          {style.title}
                        </span>
                        <span className="text-xs font-medium text-[#526058]">
                          {style.koreanLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-sm leading-snug text-[#526058]">
                        {style.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Thumb-Zone Navigation */}
      <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[54px] items-center justify-center gap-2 rounded-2xl border border-[#DCE0D6] bg-white px-6 py-3.5 text-base font-semibold text-[#3A4640] hover:bg-[#EAECE5] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" />
          <span>Back to Expressions</span>
        </button>

        <button
          type="button"
          disabled={!canProceed || isGenerating}
          onClick={onGenerateStoryboard}
          className={`inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-2xl px-8 py-4 text-lg font-bold transition-all whitespace-nowrap ${
            canProceed && !isGenerating
              ? 'bg-[#2D6A5B] text-white hover:bg-[#245549] shadow-sm cursor-pointer active:scale-[0.99]'
              : 'bg-[#DCE0D6] text-[#7D8781] cursor-not-allowed'
          }`}
        >
          {isGenerating ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span>Building 4-Beat Storyboard...</span>
            </>
          ) : (
            <>
              <span>Next: Build 30s Storyboard</span>
              <ArrowRight className="h-5 w-5" />
            </>
          )}
        </button>
      </div>
    </section>
  );
}
