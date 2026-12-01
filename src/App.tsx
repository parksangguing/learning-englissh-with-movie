import { useCallback, useEffect, useRef, useState } from 'react';
import ScreenFinal from './components/ScreenFinal';
import ScreenInput from './components/ScreenInput';
import ScreenScene from './components/ScreenScene';
import ScreenStoryboard from './components/ScreenStoryboard';
import ScreenVideo from './components/ScreenVideo';
import TopStepper from './components/TopStepper';
import {
  DEFAULT_EXPRESSIONS,
  DEFAULT_SCENE,
  DEFAULT_STORYBOARD_FROM_USER_SCRIPT,
  DEFAULT_USER_SCRIPT,
} from './data/defaultData';
import {
  decodeBeatClipsAndBuildTimeline,
  MasterTimeline,
} from './lib/clipRenderer';
import {
  BeatMediaClip,
  ExpressionItem,
  SceneConfig,
  ScreenStep,
  StoryboardBeat,
  SynthesizedLineAudio,
} from './types';

const TTS_STORAGE_KEY = 'reelspeak_tts_cache_v1';

function loadSessionTtsCache(): Map<string, SynthesizedLineAudio> {
  const map = new Map<string, SynthesizedLineAudio>();
  try {
    const raw = sessionStorage.getItem(TTS_STORAGE_KEY);
    if (!raw) return map;
    const entries = JSON.parse(raw) as Array<[string, SynthesizedLineAudio]>;
    if (Array.isArray(entries)) {
      for (const [k, v] of entries) {
        if (k && v && typeof v.audioBase64 === 'string') {
          map.set(k, v);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return map;
}

function saveSessionTtsCache(map: Map<string, SynthesizedLineAudio>) {
  try {
    const entries = Array.from(map.entries()).slice(-24);
    sessionStorage.setItem(TTS_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore quota exceeded
  }
}

function getDialogueSignature(beats: StoryboardBeat[]): string {
  return beats
    .map((b) => b.lines.map((l) => `${l.speaker}:${l.text.trim()}`).join('|'))
    .join('||');
}

function createEmptyClips(beats: StoryboardBeat[]): BeatMediaClip[] {
  return beats.map((b) => ({
    beatId: b.id,
    beatNumber: b.beatNumber,
    status: 'idle',
    lineAudios: [],
    totalDurationSec: b.endSec - b.startSec,
  }));
}

export default function App() {
  const [step, setStep] = useState<ScreenStep>(1);
  const [maxReachedStep, setMaxReachedStep] = useState<ScreenStep>(1);

  const [expressions, setExpressions] = useState<ExpressionItem[]>(DEFAULT_EXPRESSIONS);
  const [userScript, setUserScript] = useState<string>(DEFAULT_USER_SCRIPT);
  const [useUserScript, setUseUserScript] = useState<boolean>(true);
  const [scene, setScene] = useState<SceneConfig>(DEFAULT_SCENE);

  const [beats, setBeats] = useState<StoryboardBeat[]>(DEFAULT_STORYBOARD_FROM_USER_SCRIPT);
  const [isGeneratingStoryboard, setIsGeneratingStoryboard] = useState(false);
  const [regeneratingBeatNumber, setRegeneratingBeatNumber] = useState<number | null>(null);
  const [storyboardError, setStoryboardError] = useState<string | null>(null);

  const [clips, setClips] = useState<BeatMediaClip[]>(() =>
    createEmptyClips(DEFAULT_STORYBOARD_FROM_USER_SCRIPT)
  );
  const [timeline, setTimeline] = useState<MasterTimeline | null>(null);
  const [isGeneratingClips, setIsGeneratingClips] = useState(false);
  const [retryingBeatClipNumber, setRetryingBeatClipNumber] = useState<number | null>(null);
  const [videoError, setVideoError] = useState<string | null>(null);
  const [cooldownNotice, setCooldownNotice] = useState<string | null>(null);

  const [creatorName, setCreatorName] = useState<string>('Jae Yun Park');

  // Client-side caches prevent redundant Gemini API calls across edits, retries, and reloads
  const ttsLineCacheRef = useRef<Map<string, SynthesizedLineAudio> | null>(null);
  if (!ttsLineCacheRef.current) {
    ttsLineCacheRef.current = loadSessionTtsCache();
  }
  const storyboardCacheRef = useRef<Map<string, StoryboardBeat[]>>(new Map());
  const prevVoicesRef = useRef({ a: scene.charA.voice, b: scene.charB.voice });

  // Only invalidate timeline when voices actually change (style changes keep audio intact)
  useEffect(() => {
    if (
      prevVoicesRef.current.a !== scene.charA.voice ||
      prevVoicesRef.current.b !== scene.charB.voice
    ) {
      prevVoicesRef.current = { a: scene.charA.voice, b: scene.charB.voice };
      setTimeline(null);
    }
  }, [scene.charA.voice, scene.charB.voice]);

  const goToStep = (next: ScreenStep) => {
    setStep(next);
    setMaxReachedStep((prev) => (next > prev ? next : prev));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLoadSample = () => {
    setExpressions(DEFAULT_EXPRESSIONS);
    setUserScript(DEFAULT_USER_SCRIPT);
    setUseUserScript(true);
    setScene(DEFAULT_SCENE);
  };

  const handleResetAll = () => {
    setExpressions(DEFAULT_EXPRESSIONS);
    setUserScript(DEFAULT_USER_SCRIPT);
    setUseUserScript(true);
    setScene(DEFAULT_SCENE);
    setBeats(DEFAULT_STORYBOARD_FROM_USER_SCRIPT);
    setClips(createEmptyClips(DEFAULT_STORYBOARD_FROM_USER_SCRIPT));
    setTimeline(null);
    setStoryboardError(null);
    setVideoError(null);
    setCooldownNotice(null);
    setMaxReachedStep(1);
    setStep(1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const parseJsonSafe = async <T,>(
    resp: Response,
    fallbackMsg: string,
    requestLabel: string
  ): Promise<T> => {
    const raw = await resp.text();
    const contentType = resp.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      const trimmed = raw.replace(/\s+/g, ' ').trim();
      const snippet = trimmed.length > 220 ? `${trimmed.slice(0, 220)}...` : trimmed;
      if (trimmed.startsWith('<')) {
        throw new Error(
          `[HTTP ${resp.status}] ${requestLabel} — ${fallbackMsg} (Server returned HTML instead of JSON. Check that the Node backend server is running.)`
        );
      }
      throw new Error(
        `[HTTP ${resp.status}] ${requestLabel} — ${snippet || fallbackMsg}`
      );
    }
    try {
      return JSON.parse(raw) as T;
    } catch {
      throw new Error(
        `[HTTP ${resp.status}] ${requestLabel} — ${fallbackMsg} (Invalid JSON response)`
      );
    }
  };

  const postJsonWithAutoRetry = useCallback(
    async <T extends { error?: string; status?: number; path?: string; retryAfterSec?: number }>(
      url: string,
      payload: unknown,
      fallbackMsg: string,
      taskLabel: string,
      maxRateRetries = 4
    ): Promise<T> => {
      const requestLabel = `POST ${url}`;
      for (let attempt = 0; attempt <= maxRateRetries; attempt++) {
        let resp: Response;
        try {
          resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          });
        } catch (netErr) {
          const msg = netErr instanceof Error ? netErr.message : 'Network error';
          throw new Error(`[Network Error] ${requestLabel} — ${msg}`);
        }

        const data = await parseJsonSafe<T>(resp, fallbackMsg, requestLabel);

        if (resp.status === 429 && attempt < maxRateRetries) {
          const waitSec = Math.min(45, Math.max(8, data.retryAfterSec ?? 16));
          for (let remaining = waitSec; remaining > 0; remaining--) {
            setCooldownNotice(
              `Free-tier API quota reached while ${taskLabel}. Pausing ${remaining}s and resuming automatically...`
            );
            await new Promise((r) => setTimeout(r, 1000));
          }
          setCooldownNotice(null);
          continue;
        }

        if (!resp.ok) {
          const code = data.status || resp.status;
          const path = data.path || url;
          const detail = data.error || fallbackMsg;
          throw new Error(`[HTTP ${code}] POST ${path} — ${detail}`);
        }

        setCooldownNotice(null);
        return data;
      }

      throw new Error(`[HTTP 429] ${requestLabel} — ${fallbackMsg}`);
    },
    []
  );

  const applyStoryboardResult = (nextBeats: StoryboardBeat[]) => {
    const sameDialogue = getDialogueSignature(nextBeats) === getDialogueSignature(beats);
    setBeats(nextBeats);
    if (!sameDialogue) {
      setClips(createEmptyClips(nextBeats));
      setTimeline(null);
    }
    goToStep(3);
  };

  const handleGenerateStoryboard = async () => {
    setIsGeneratingStoryboard(true);
    setStoryboardError(null);
    setCooldownNotice(null);

    const validExps = expressions.filter((e) => e.english.trim().length > 0);
    const cacheKey = JSON.stringify({
      expressions: validExps.map((e) => ({ e: e.english.trim(), m: e.movie.trim() })),
      place: scene.place.trim(),
      situation: scene.situation.trim(),
      charA: scene.charA.name.trim(),
      charB: scene.charB.name.trim(),
      style: scene.style,
      userScript: userScript.trim(),
      useUserScript,
    });

    try {
      // Reuse pre-built storyboard when the default script & scene are unchanged; otherwise 1 AI storyboard call
      const isUnchangedDefault =
        useUserScript &&
        userScript.trim() === DEFAULT_USER_SCRIPT.trim() &&
        scene.place.trim() === DEFAULT_SCENE.place.trim() &&
        scene.situation.trim() === DEFAULT_SCENE.situation.trim() &&
        scene.charA.name.trim() === DEFAULT_SCENE.charA.name.trim() &&
        scene.charB.name.trim() === DEFAULT_SCENE.charB.name.trim() &&
        validExps.length === DEFAULT_EXPRESSIONS.length &&
        validExps.every((e, i) => e.english.trim() === DEFAULT_EXPRESSIONS[i].english.trim());

      if (isUnchangedDefault) {
        applyStoryboardResult(DEFAULT_STORYBOARD_FROM_USER_SCRIPT);
        return;
      }

      const cachedBeats = storyboardCacheRef.current.get(cacheKey);
      if (cachedBeats) {
        applyStoryboardResult(cachedBeats);
        return;
      }

      const data = await postJsonWithAutoRetry<{
        beats?: StoryboardBeat[];
        error?: string;
        retryAfterSec?: number;
      }>(
        '/api/storyboard/generate',
        {
          expressions: validExps,
          scene,
          userScript,
          useUserScript,
        },
        'Failed to generate storyboard.',
        'building storyboard'
      );

      if (!data.beats) {
        throw new Error(data.error || 'Failed to generate storyboard.');
      }
      storyboardCacheRef.current.set(cacheKey, data.beats);
      applyStoryboardResult(data.beats);
    } catch (err) {
      setCooldownNotice(null);
      setStoryboardError(
        err instanceof Error ? err.message : 'Unable to generate storyboard.'
      );
    } finally {
      setIsGeneratingStoryboard(false);
    }
  };

  const handleUpdateBeat = (beatNumber: 1 | 2 | 3 | 4, updated: StoryboardBeat) => {
    setBeats((prev) => prev.map((b) => (b.beatNumber === beatNumber ? updated : b)));
    setTimeline(null);
  };

  const handleRegenerateBeat = async (beatNumber: 1 | 2 | 3 | 4) => {
    setRegeneratingBeatNumber(beatNumber);
    setStoryboardError(null);
    setCooldownNotice(null);
    const validExps = expressions.filter((e) => e.english.trim().length > 0);

    try {
      const data = await postJsonWithAutoRetry<{
        beat?: StoryboardBeat;
        error?: string;
        retryAfterSec?: number;
      }>(
        '/api/storyboard/regenerate-beat',
        {
          beatNumber,
          beats,
          expressions: validExps,
          scene,
        },
        `Failed to regenerate Beat ${beatNumber}.`,
        `regenerating Beat ${beatNumber}`
      );
      if (!data.beat) {
        throw new Error(data.error || `Failed to regenerate Beat ${beatNumber}.`);
      }
      setBeats((prev) =>
        prev.map((b) => (b.beatNumber === beatNumber ? data.beat! : b))
      );
      setTimeline(null);
    } catch (err) {
      setCooldownNotice(null);
      setStoryboardError(
        err instanceof Error ? err.message : 'Failed to regenerate beat.'
      );
    } finally {
      setRegeneratingBeatNumber(null);
    }
  };

  const synthesizeSingleBeatClip = useCallback(
    async (beat: StoryboardBeat): Promise<BeatMediaClip> => {
      const cache = ttsLineCacheRef.current!;
      const uncachedLines = beat.lines.filter((line) => {
        const voice = line.speaker === 'B' ? scene.charB.voice : scene.charA.voice;
        const key = `${voice}::${line.text.trim()}`;
        return !cache.has(key);
      });

      if (uncachedLines.length > 0) {
        const data = await postJsonWithAutoRetry<{
          lineAudios?: SynthesizedLineAudio[];
          error?: string;
          status?: number;
          path?: string;
          retryAfterSec?: number;
        }>(
          '/api/tts/beat',
          {
            beatNumber: beat.beatNumber,
            lines: uncachedLines,
            charAVoice: scene.charA.voice,
            charBVoice: scene.charB.voice,
            moodHint: `${beat.label} beat in a calm, clear English learning short film.`,
          },
          `Failed generating Clip ${beat.beatNumber}.`,
          `generating Clip ${beat.beatNumber}`
        );

        if (!data.lineAudios) {
          throw new Error(
            `[HTTP 500] POST /api/tts/beat — ${data.error || `Failed generating Clip ${beat.beatNumber}.`}`
          );
        }

        for (const audio of data.lineAudios) {
          const voice = audio.speaker === 'B' ? scene.charB.voice : scene.charA.voice;
          const key = `${voice}::${audio.text.trim()}`;
          cache.set(key, audio);
        }
        saveSessionTtsCache(cache);
      }

      const resolvedLineAudios: SynthesizedLineAudio[] = beat.lines.map((line) => {
        const voice = line.speaker === 'B' ? scene.charB.voice : scene.charA.voice;
        const key = `${voice}::${line.text.trim()}`;
        const cached = cache.get(key)!;
        return {
          ...cached,
          lineId: line.id,
        };
      });

      return {
        beatId: beat.id,
        beatNumber: beat.beatNumber,
        status: 'ready',
        lineAudios: resolvedLineAudios,
        totalDurationSec: resolvedLineAudios.reduce(
          (sum: number, l: SynthesizedLineAudio) => sum + l.durationSec,
          0
        ),
      };
    },
    [postJsonWithAutoRetry, scene.charA.voice, scene.charB.voice]
  );

  const buildMasterTimelineFromClips = useCallback(
    async (readyClips: BeatMediaClip[]) => {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const decodeCtx = new AudioCtx();
      try {
        const builtTimeline = await decodeBeatClipsAndBuildTimeline(
          beats,
          readyClips,
          decodeCtx,
          true
        );
        setTimeline(builtTimeline);
      } finally {
        await decodeCtx.close().catch(() => {});
      }
    },
    [beats]
  );

  const handleGenerateAllClips = useCallback(async () => {
    setIsGeneratingClips(true);
    setVideoError(null);
    setCooldownNotice(null);
    setTimeline(null);

    const allAlreadyReady = clips.every((c) => c.status === 'ready');
    const workingClips: BeatMediaClip[] = allAlreadyReady
      ? createEmptyClips(beats)
      : clips.map((c) => (c.status === 'ready' ? c : { ...c, status: 'idle', errorMessage: undefined }));
    setClips(workingClips);

    try {
      const completedClips: BeatMediaClip[] = [...workingClips];

      // Make 1 batched multi-speaker TTS call per beat sequentially, skipping already-ready beats
      for (let i = 0; i < beats.length; i++) {
        const beat = beats[i];
        if (completedClips[i]?.status === 'ready') {
          continue;
        }

        setClips((prev) =>
          prev.map((c) =>
            c.beatNumber === beat.beatNumber
              ? { ...c, status: 'generating', errorMessage: undefined }
              : c
          )
        );

        try {
          const readyClip = await synthesizeSingleBeatClip(beat);
          completedClips[i] = readyClip;
          setClips((prev) =>
            prev.map((c) => (c.beatNumber === beat.beatNumber ? readyClip : c))
          );
        } catch (beatErr) {
          const errMsg =
            beatErr instanceof Error
              ? beatErr.message
              : `Failed generating Clip ${beat.beatNumber}.`;
          setClips((prev) =>
            prev.map((c) =>
              c.beatNumber === beat.beatNumber
                ? { ...c, status: 'error', errorMessage: errMsg }
                : c
            )
          );
          throw beatErr;
        }
      }

      await buildMasterTimelineFromClips(completedClips);
    } catch (err) {
      setCooldownNotice(null);
      setVideoError(
        err instanceof Error ? err.message : 'Unable to synthesize voice clips.'
      );
    } finally {
      setIsGeneratingClips(false);
    }
  }, [beats, buildMasterTimelineFromClips, clips, synthesizeSingleBeatClip]);

  const handleRetryBeatClip = useCallback(
    async (beatNumber: 1 | 2 | 3 | 4) => {
      const beat = beats.find((b) => b.beatNumber === beatNumber);
      if (!beat) return;

      setRetryingBeatClipNumber(beatNumber);
      setVideoError(null);
      setCooldownNotice(null);

      setClips((prev) =>
        prev.map((c) =>
          c.beatNumber === beatNumber
            ? { ...c, status: 'generating', errorMessage: undefined }
            : c
        )
      );

      try {
        const readyClip = await synthesizeSingleBeatClip(beat);
        const nextClips = clips.map((c) =>
          c.beatNumber === beatNumber ? readyClip : c
        );
        setClips(nextClips);

        if (nextClips.every((c) => c.status === 'ready')) {
          await buildMasterTimelineFromClips(nextClips);
        }
      } catch (err) {
        const errMsg =
          err instanceof Error
            ? err.message
            : `Failed regenerating Clip ${beatNumber}.`;
        setCooldownNotice(null);
        setClips((prev) =>
          prev.map((c) =>
            c.beatNumber === beatNumber
              ? { ...c, status: 'error', errorMessage: errMsg }
              : c
          )
        );
        setVideoError(errMsg);
      } finally {
        setRetryingBeatClipNumber(null);
      }
    },
    [beats, buildMasterTimelineFromClips, clips, synthesizeSingleBeatClip]
  );

  const handleProceedToVideo = () => {
    goToStep(4);
    if (!timeline && !isGeneratingClips) {
      handleGenerateAllClips();
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F6F2] text-[#1F2924]">
      <TopStepper
        currentStep={step}
        maxReachedStep={maxReachedStep}
        onSelectStep={(s) => goToStep(s)}
        onResetAll={handleResetAll}
      />

      <main className="pb-12">
        {step === 1 && (
          <ScreenInput
            expressions={expressions}
            onChangeExpressions={setExpressions}
            userScript={userScript}
            useUserScript={useUserScript}
            onChangeUserScript={setUserScript}
            onToggleUseUserScript={setUseUserScript}
            onLoadSample={handleLoadSample}
            onNext={() => goToStep(2)}
          />
        )}

        {step === 2 && (
          <ScreenScene
            scene={scene}
            onChangeScene={setScene}
            isGenerating={isGeneratingStoryboard}
            errorMessage={storyboardError}
            cooldownNotice={cooldownNotice}
            onBack={() => goToStep(1)}
            onGenerateStoryboard={handleGenerateStoryboard}
          />
        )}

        {step === 3 && (
          <ScreenStoryboard
            beats={beats}
            expressions={expressions}
            scene={scene}
            regeneratingBeatNumber={regeneratingBeatNumber}
            errorMessage={storyboardError}
            cooldownNotice={cooldownNotice}
            onUpdateBeat={handleUpdateBeat}
            onRegenerateBeat={handleRegenerateBeat}
            onBack={() => goToStep(2)}
            onNext={handleProceedToVideo}
          />
        )}

        {step === 4 && (
          <ScreenVideo
            beats={beats}
            expressions={expressions}
            scene={scene}
            clips={clips}
            timeline={timeline}
            isGeneratingClips={isGeneratingClips}
            retryingBeatNumber={retryingBeatClipNumber}
            errorMessage={videoError}
            cooldownNotice={cooldownNotice}
            onGenerateAllClips={handleGenerateAllClips}
            onRetryBeatClip={handleRetryBeatClip}
            onBack={() => goToStep(3)}
            onNext={() => goToStep(5)}
          />
        )}

        {step === 5 && timeline && (
          <ScreenFinal
            timeline={timeline}
            scene={scene}
            creatorName={creatorName}
            onChangeCreatorName={setCreatorName}
            onBack={() => goToStep(4)}
            onStartOver={handleResetAll}
          />
        )}
      </main>
    </div>
  );
}
