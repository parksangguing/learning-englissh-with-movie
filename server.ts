import dotenv from 'dotenv';
dotenv.config();

import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getAiClient(apiVersion?: string): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractRetryAfterSec(raw: string): number {
  const match = raw.match(/retry(?:\s+in|Delay["']?\s*[:=]\s*["']?)\s*(\d+(?:\.\d+)?)s/i);
  if (match && match[1]) {
    const parsed = Math.ceil(Number(match[1]));
    return Math.min(45, Math.max(8, parsed + 1));
  }
  return 16;
}

function getFriendlyError(err: unknown): { status: number; message: string; retryAfterSec?: number } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403')) {
    return {
      status: 403,
      message: 'Please check your GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    const retryAfterSec = extractRetryAfterSec(raw);
    return {
      status: 429,
      retryAfterSec,
      message: `Gemini API rate limit reached. Waiting ${retryAfterSec}s before retrying automatically.`,
    };
  }
  if (raw.includes('GEMINI_API_KEY is not configured')) {
    return {
      status: 500,
      message: 'GEMINI_API_KEY is missing. Please add it in Settings > Secrets.',
    };
  }
  return { status: 500, message: raw || 'Unexpected error calling Gemini API.' };
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      // Do not hammer 429s in a tight loop; let the caller apply full cooldown
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
        throw err;
      }
      const isTransient = msg.includes('503') || msg.includes('500') || msg.includes('timeout');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 800 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

// Server-side caches & sequential TTS pacing queue to prevent free-tier 429 bursts
const ttsLineCache = new Map<string, { audioBase64: string; durationSec: number }>();
const storyboardCache = new Map<string, unknown>();

let ttsQueueTail: Promise<void> = Promise.resolve();
let lastLiveTtsCallAt = 0;
const MIN_TTS_GAP_MS = 2800;

function enqueueTtsCall<T>(task: () => Promise<T>): Promise<T> {
  const run = ttsQueueTail.then(async () => {
    const elapsed = Date.now() - lastLiveTtsCallAt;
    if (lastLiveTtsCallAt > 0 && elapsed < MIN_TTS_GAP_MS) {
      await new Promise((r) => setTimeout(r, MIN_TTS_GAP_MS - elapsed));
    }
    try {
      return await task();
    } finally {
      lastLiveTtsCallAt = Date.now();
    }
  });
  ttsQueueTail = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

function computeWavDurationSec(base64Wav: string): number {
  const buf = Buffer.from(base64Wav, 'base64');
  // Standard PCM WAV header is 44 bytes; bytes 28..31 = byteRate (uint32LE), 40..43 = dataSize
  if (buf.length <= 44) return 2.0;
  const byteRate = buf.readUInt32LE(28) || 48000;
  const dataSize = buf.length - 44;
  return Math.max(0.6, Number((dataSize / byteRate).toFixed(3)));
}

interface ExpressionInput {
  id: string;
  english: string;
  korean: string;
  movie: string;
}

interface SceneInput {
  place: string;
  situation: string;
  style: string;
  charA: { name: string; outfitName: string; voice: string };
  charB: { name: string; outfitName: string; voice: string };
}

const BEAT_META = [
  { beatNumber: 1, label: 'Hook', timeRange: '0-7s', startSec: 0, endSec: 7 },
  { beatNumber: 2, label: 'Problem', timeRange: '7-15s', startSec: 7, endSec: 15 },
  { beatNumber: 3, label: 'Turn', timeRange: '15-23s', startSec: 15, endSec: 23 },
  { beatNumber: 4, label: 'Close', timeRange: '23-30s', startSec: 23, endSec: 30 },
] as const;

const beatResponseSchema = {
  type: Type.OBJECT,
  properties: {
    beats: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          beatNumber: { type: Type.INTEGER },
          sceneDescription: { type: Type.STRING },
          lines: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                speaker: { type: Type.STRING },
                text: { type: Type.STRING },
              },
              required: ['speaker', 'text'],
            },
          },
          visualCue: {
            type: Type.OBJECT,
            properties: {
              propType: { type: Type.STRING },
              charAMood: { type: Type.STRING },
              charBMood: { type: Type.STRING },
              cameraMotion: { type: Type.STRING },
            },
            required: ['propType', 'charAMood', 'charBMood', 'cameraMotion'],
          },
        },
        required: ['beatNumber', 'sceneDescription', 'lines', 'visualCue'],
      },
    },
  },
  required: ['beats'],
};

const singleBeatResponseSchema = {
  type: Type.OBJECT,
  properties: {
    sceneDescription: { type: Type.STRING },
    lines: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          speaker: { type: Type.STRING },
          text: { type: Type.STRING },
        },
        required: ['speaker', 'text'],
      },
    },
    visualCue: {
      type: Type.OBJECT,
      properties: {
        propType: { type: Type.STRING },
        charAMood: { type: Type.STRING },
        charBMood: { type: Type.STRING },
        cameraMotion: { type: Type.STRING },
      },
      required: ['propType', 'charAMood', 'charBMood', 'cameraMotion'],
    },
  },
  required: ['sceneDescription', 'lines', 'visualCue'],
};

const ALLOWED_PROPS = new Set([
  'countryside_start',
  'empty_pantry',
  'friendly_zombies',
  'building_house',
  'cozy_porch',
  'cafe_table',
  'rooftop_sunset',
]);

const ALLOWED_MOODS = new Set([
  'worried',
  'calm',
  'warm',
  'surprised',
  'hopeful',
  'determined',
  'happy',
]);

const ALLOWED_MOTIONS = new Set(['slow_pan', 'zoom_in', 'two_shot', 'wide_pull']);

function sanitizeVisualCue(cue: Record<string, string> | undefined, beatNumber: number) {
  const defaultProps = ['countryside_start', 'empty_pantry', 'friendly_zombies', 'building_house'];
  return {
    propType: cue && ALLOWED_PROPS.has(cue.propType) ? cue.propType : defaultProps[beatNumber - 1] || 'cozy_porch',
    charAMood: cue && ALLOWED_MOODS.has(cue.charAMood) ? cue.charAMood : 'calm',
    charBMood: cue && ALLOWED_MOODS.has(cue.charBMood) ? cue.charBMood : 'warm',
    cameraMotion: cue && ALLOWED_MOTIONS.has(cue.cameraMotion) ? cue.cameraMotion : 'two_shot',
  };
}

const app = express();
app.use(express.json({ limit: '4mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    apiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    environment: process.env.NODE_ENV || 'development',
    models: {
      storyboard: 'gemini-4-hydrogen',
      ttsMultiSpeaker: 'gemini-3.8-flash-tts',
      ttsSingleSpeaker: 'gemini-3.8-flash-lite-tts',
    },
    routes: [
      'GET /api/health',
      'POST /api/storyboard/generate',
      'POST /api/storyboard/regenerate-beat',
      'POST /api/tts/beat',
      'POST /api/tts/film',
    ],
  });
});

app.post('/api/storyboard/generate', async (req: Request, res: Response) => {
  try {
    const {
      expressions,
      scene,
      userScript,
      useUserScript,
    }: {
      expressions: ExpressionInput[];
      scene: SceneInput;
      userScript?: string;
      useUserScript?: boolean;
    } = req.body ?? {};

    if (!Array.isArray(expressions) || expressions.length < 5) {
      res.status(400).json({ error: 'Please provide at least 5 English expressions.' });
      return;
    }

    const uniqueMovies = new Set(
      expressions.map((e) => e.movie.trim().toLowerCase()).filter(Boolean)
    );
    if (uniqueMovies.size < 2) {
      res.status(400).json({ error: 'Please include expressions from at least 2 different movies.' });
      return;
    }

    const sbCacheKey = JSON.stringify({ expressions, scene, userScript, useUserScript });
    if (storyboardCache.has(sbCacheKey)) {
      res.json({ beats: storyboardCache.get(sbCacheKey) });
      return;
    }

    const ai = getAiClient();
    const expressionListText = expressions
      .map((e, i) => `${i + 1}. "${e.english.trim()}" (Korean: ${e.korean}, Movie: ${e.movie})`)
      .join('\n');

    const scriptInstruction =
      useUserScript && userScript?.trim()
        ? `The user wrote this exact script draft. Map these exact spoken lines across the 4 beats (0-7s Hook, 7-15s Problem, 15-23s Turn, 23-30s Close) without altering any wording unless needed to keep every required expression exact and total words between 60 and 70:\n${userScript.trim()}`
        : `Write an engaging, lighthearted, family-friendly 30-second dialogue between ${scene.charA.name} (speaker "A") and ${scene.charB.name} (speaker "B") set in "${scene.place}". Situation: "${scene.situation}".`;

    const prompt = `
You are a friendly short-film writer for Korean university students learning everyday English.

Create a 4-beat storyboard for a 30-second animated clip:
- Beat 1: Hook (0-7s)
- Beat 2: Problem (7-15s)
- Beat 3: Turn (15-23s)
- Beat 4: Close (23-30s)

Characters:
- Speaker "A": ${scene.charA.name} wearing ${scene.charA.outfitName}
- Speaker "B": ${scene.charB.name} wearing ${scene.charB.outfitName}
Visual style: ${scene.style}

${scriptInstruction}

MANDATORY RULES:
1. You MUST include EVERY SINGLE one of these expressions EXACTLY as typed (exact spelling, capitalization, and punctuation) in the dialogue lines:
${expressionListText}
2. TOTAL spoken words across ALL lines in ALL 4 beats MUST be strictly between 60 and 70 words. Count carefully before answering!
3. Speaker field in each line MUST be strictly "A" or "B".
4. Family-friendly only. NO real people, celebrities, copyrighted movie characters, or brand logos.
5. Each beat's "sceneDescription" should be 1-2 short, vivid sentences describing the visual action with ${scene.charA.name} and ${scene.charB.name} in ${scene.place}.
6. For "visualCue":
   - propType must be one of: countryside_start, empty_pantry, friendly_zombies, building_house, cozy_porch, cafe_table, rooftop_sunset
   - charAMood and charBMood must each be one of: worried, calm, warm, surprised, hopeful, determined, happy
   - cameraMotion must be one of: slow_pan, zoom_in, two_shot, wide_pull
`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You return strictly valid JSON matching the schema. Keep total spoken words across all 4 beats strictly between 60 and 70 words, and preserve every required English expression verbatim.',
          responseMimeType: 'application/json',
          responseSchema: beatResponseSchema,
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      beats?: Array<{
        beatNumber: number;
        sceneDescription: string;
        lines: Array<{ speaker: string; text: string }>;
        visualCue?: Record<string, string>;
      }>;
    };

    if (!parsed.beats || parsed.beats.length !== 4) {
      throw new Error('Model returned an incomplete storyboard. Please try again.');
    }

    const formattedBeats = BEAT_META.map((meta, idx) => {
      const rawBeat = parsed.beats?.[idx];
      const cleanLines = (rawBeat?.lines ?? []).map((l, lIdx) => ({
        id: `beat-${meta.beatNumber}-line-${lIdx + 1}-${Date.now()}`,
        speaker: (l.speaker === 'B' ? 'B' : 'A') as 'A' | 'B',
        text: (l.text ?? '').trim(),
      }));

      return {
        id: `beat-${meta.beatNumber}`,
        beatNumber: meta.beatNumber,
        label: meta.label,
        timeRange: meta.timeRange,
        startSec: meta.startSec,
        endSec: meta.endSec,
        sceneDescription: (rawBeat?.sceneDescription ?? '').trim(),
        lines: cleanLines,
        subtitles: cleanLines.map((l) => l.text),
        visualCue: sanitizeVisualCue(rawBeat?.visualCue, meta.beatNumber),
      };
    });

    if (storyboardCache.size > 50) {
      const oldestKey = storyboardCache.keys().next().value;
      if (oldestKey) storyboardCache.delete(oldestKey);
    }
    storyboardCache.set(sbCacheKey, formattedBeats);

    res.json({ beats: formattedBeats });
  } catch (err) {
    const { status, message, retryAfterSec } = getFriendlyError(err);
    res.status(status).json({
      error: message,
      status,
      path: req.originalUrl,
      ...(retryAfterSec ? { retryAfterSec } : {}),
    });
  }
});

app.post('/api/storyboard/regenerate-beat', async (req: Request, res: Response) => {
  try {
    const {
      beatNumber,
      beats,
      expressions,
      scene,
    }: {
      beatNumber: 1 | 2 | 3 | 4;
      beats: Array<{
        beatNumber: number;
        label: string;
        timeRange: string;
        sceneDescription: string;
        lines: Array<{ speaker: 'A' | 'B'; text: string }>;
      }>;
      expressions: ExpressionInput[];
      scene: SceneInput;
    } = req.body ?? {};

    if (!beatNumber || !Array.isArray(beats) || beats.length !== 4) {
      res.status(400).json({ error: 'Invalid storyboard beat payload.' });
      return;
    }

    const otherBeatsText = beats
      .filter((b) => b.beatNumber !== beatNumber)
      .map(
        (b) =>
          `Beat ${b.beatNumber} (${b.label} ${b.timeRange}): ${b.lines
            .map((l) => `${l.speaker}: ${l.text}`)
            .join(' / ')}`
      )
      .join('\n');

    const otherDialogue = beats
      .filter((b) => b.beatNumber !== beatNumber)
      .flatMap((b) => b.lines.map((l) => l.text))
      .join(' ');

    const otherWordCount = otherDialogue.trim().split(/\s+/).filter(Boolean).length;
    const minWords = Math.max(8, 60 - otherWordCount);
    const maxWords = Math.max(minWords + 4, 70 - otherWordCount);

    const missingInOthers = expressions.filter(
      (exp) => exp.english.trim() && !otherDialogue.includes(exp.english.trim())
    );

    const targetMeta = BEAT_META[beatNumber - 1];
    const ai = getAiClient();

    const prompt = `
Regenerate ONLY Beat ${beatNumber} (${targetMeta.label}, ${targetMeta.timeRange}) of this 30-second English learning short film.

Setting: ${scene.place}
Situation: ${scene.situation}
Style: ${scene.style}
Characters:
- A: ${scene.charA.name} (${scene.charA.outfitName})
- B: ${scene.charB.name} (${scene.charB.outfitName})

Context from the other 3 beats (do NOT repeat these lines, make Beat ${beatNumber} flow naturally with them):
${otherBeatsText}

MANDATORY RULES FOR BEAT ${beatNumber}:
1. You MUST include these exact expressions verbatim in Beat ${beatNumber}'s lines (exact spelling, capitalization, and punctuation):
${
  missingInOthers.length > 0
    ? missingInOthers.map((e) => `- "${e.english.trim()}"`).join('\n')
    : '(None missing from other beats, write natural connecting dialogue.)'
}
2. Total spoken words in Beat ${beatNumber} MUST be between ${minWords} and ${maxWords} words so the full 4-beat film stays 60-70 words.
3. Speaker must be "A" or "B".
4. Family-friendly only, no real people, celebrities, movie characters, or logos.
5. visualCue.propType must be one of: countryside_start, empty_pantry, friendly_zombies, building_house, cozy_porch, cafe_table, rooftop_sunset
   visualCue.charAMood and charBMood: worried, calm, warm, surprised, hopeful, determined, happy
   visualCue.cameraMotion: slow_pan, zoom_in, two_shot, wide_pull
`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Return strictly valid JSON for the single regenerated beat, matching the word count target and preserving required expressions verbatim.',
          responseMimeType: 'application/json',
          responseSchema: singleBeatResponseSchema,
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      sceneDescription: string;
      lines: Array<{ speaker: string; text: string }>;
      visualCue?: Record<string, string>;
    };

    const cleanLines = (parsed.lines ?? []).map((l, idx) => ({
      id: `beat-${beatNumber}-line-${idx + 1}-${Date.now()}`,
      speaker: (l.speaker === 'B' ? 'B' : 'A') as 'A' | 'B',
      text: (l.text ?? '').trim(),
    }));

    res.json({
      beat: {
        id: `beat-${beatNumber}`,
        beatNumber,
        label: targetMeta.label,
        timeRange: targetMeta.timeRange,
        startSec: targetMeta.startSec,
        endSec: targetMeta.endSec,
        sceneDescription: (parsed.sceneDescription ?? '').trim(),
        lines: cleanLines,
        subtitles: cleanLines.map((l) => l.text),
        visualCue: sanitizeVisualCue(parsed.visualCue, beatNumber),
      },
    });
  } catch (err) {
    const { status, message, retryAfterSec } = getFriendlyError(err);
    res.status(status).json({
      error: message,
      status,
      path: req.originalUrl,
      ...(retryAfterSec ? { retryAfterSec } : {}),
    });
  }
});

interface WavPcmData {
  sampleRate: number;
  samples: Int16Array;
}

function parsePcmWav(base64Wav: string): WavPcmData | null {
  const buf = Buffer.from(base64Wav, 'base64');
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }

  let offset = 12;
  let numChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ' && bodyStart + 16 <= buf.length) {
      numChannels = buf.readUInt16LE(bodyStart + 2) || 1;
      sampleRate = buf.readUInt32LE(bodyStart + 4) || 24000;
      bitsPerSample = buf.readUInt16LE(bodyStart + 14) || 16;
    } else if (chunkId === 'data') {
      dataOffset = bodyStart;
      dataSize = Math.min(chunkSize, buf.length - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize < 4 || bitsPerSample !== 16) {
    return null;
  }

  const totalFrames = Math.floor(dataSize / (2 * numChannels));
  const mono = new Int16Array(totalFrames);
  for (let i = 0; i < totalFrames; i++) {
    if (numChannels === 1) {
      mono[i] = buf.readInt16LE(dataOffset + i * 2);
    } else {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        sum += buf.readInt16LE(dataOffset + (i * numChannels + ch) * 2);
      }
      mono[i] = Math.round(sum / numChannels);
    }
  }

  return { sampleRate, samples: mono };
}

function encodePcm16Wav(samples: Int16Array, sampleRate: number): { audioBase64: string; durationSec: number } {
  const safeSamples = new Int16Array(samples);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.008), Math.floor(safeSamples.length / 4));
  for (let i = 0; i < fadeSamples; i++) {
    const gain = i / fadeSamples;
    safeSamples[i] = Math.round(safeSamples[i] * gain);
    const tailIdx = safeSamples.length - 1 - i;
    safeSamples[tailIdx] = Math.round(safeSamples[tailIdx] * gain);
  }

  const dataByteLen = safeSamples.length * 2;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataByteLen, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // ByteRate
  header.writeUInt16LE(2, 32); // BlockAlign
  header.writeUInt16LE(16, 34); // BitsPerSample
  header.write('data', 36);
  header.writeUInt32LE(dataByteLen, 40);

  const pcmBuf = Buffer.from(safeSamples.buffer, safeSamples.byteOffset, safeSamples.byteLength);
  const wavBuf = Buffer.concat([header, pcmBuf]);
  return {
    audioBase64: wavBuf.toString('base64'),
    durationSec: Math.max(0.45, Number((safeSamples.length / sampleRate).toFixed(3))),
  };
}

function splitWavByLineTranscripts(
  base64Wav: string,
  lines: Array<{ text: string }>
): Array<{ audioBase64: string; durationSec: number }> {
  if (lines.length <= 1) {
    return [{ audioBase64: base64Wav, durationSec: computeWavDurationSec(base64Wav) }];
  }

  const parsed = parsePcmWav(base64Wav);
  if (!parsed || parsed.samples.length < parsed.sampleRate * 0.5) {
    return lines.map(() => ({ audioBase64: base64Wav, durationSec: computeWavDurationSec(base64Wav) }));
  }

  const { sampleRate, samples } = parsed;
  const frameLen = Math.max(80, Math.floor(sampleRate * 0.01)); // 10ms frames
  const totalFrames = Math.floor(samples.length / frameLen);
  if (totalFrames < lines.length * 10) {
    return lines.map((_, idx) => {
      const s = Math.floor((idx / lines.length) * samples.length);
      const e = Math.floor(((idx + 1) / lines.length) * samples.length);
      return encodePcm16Wav(samples.subarray(s, Math.max(s + 1, e)), sampleRate);
    });
  }

  const rms = new Float32Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) {
    let sq = 0;
    const base = f * frameLen;
    for (let k = 0; k < frameLen; k++) {
      const v = samples[base + k];
      sq += v * v;
    }
    rms[f] = Math.sqrt(sq / frameLen);
  }

  const sortedRms = Array.from(rms).sort((a, b) => a - b);
  const speechScale = Math.max(120, sortedRms[Math.floor(sortedRms.length * 0.9)] || 1000);
  const silenceThresh = speechScale * 0.045;

  let activeStart = 0;
  while (activeStart < totalFrames - 1 && rms[activeStart] < silenceThresh) {
    activeStart++;
  }
  activeStart = Math.max(0, activeStart - 4);

  let activeEnd = totalFrames - 1;
  while (activeEnd > activeStart + 1 && rms[activeEnd] < silenceThresh) {
    activeEnd--;
  }
  activeEnd = Math.min(totalFrames, activeEnd + 6);

  const weights = lines.map((l) => {
    const t = l.text.trim();
    const punct = t.match(/[.,!?…—-]/g)?.length ?? 0;
    return Math.max(8, t.length + punct * 5);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  // Quantize to 20ms steps for fast optimal boundary DP
  const stepFrames = 2;
  const stepStart = Math.floor(activeStart / stepFrames);
  const stepEnd = Math.max(stepStart + lines.length * 4, Math.floor(activeEnd / stepFrames));
  const spanSteps = stepEnd - stepStart;

  const expectedSteps = weights.map((w) => (w / totalWeight) * spanSteps);
  const minSteps = expectedSteps.map((e) => Math.max(10, Math.floor(e * 0.32)));

  const cumTargets: number[] = [];
  let acc = 0;
  for (let i = 0; i < lines.length - 1; i++) {
    acc += expectedSteps[i];
    cumTargets.push(stepStart + Math.round(acc));
  }

  const stepCost = (s: number): number => {
    const fCenter = Math.min(totalFrames - 1, Math.max(0, s * stepFrames));
    let sum = 0;
    let cnt = 0;
    for (let df = -2; df <= 2; df++) {
      const idx = fCenter + df;
      if (idx >= 0 && idx < totalFrames) {
        sum += rms[idx];
        cnt++;
      }
    }
    return (sum / Math.max(1, cnt)) / speechScale;
  };

  const numBoundaries = lines.length - 1;
  const avgStepSpan = spanSteps / lines.length;
  const radius = Math.max(25, Math.round(avgStepSpan * 0.42));

  const candidates: number[][] = [];
  for (let b = 0; b < numBoundaries; b++) {
    const lo = Math.max(stepStart + minSteps[0], cumTargets[b] - radius);
    const hi = Math.min(stepEnd - minSteps[lines.length - 1], cumTargets[b] + radius);
    const list: number[] = [];
    for (let s = lo; s <= hi; s++) {
      list.push(s);
    }
    if (list.length === 0) {
      list.push(Math.min(stepEnd - 2, Math.max(stepStart + 2, cumTargets[b])));
    }
    candidates.push(list);
  }

  // Dynamic programming over boundary candidates
  const dpCost: number[][] = candidates.map((c) => new Array(c.length).fill(Infinity));
  const dpPrev: number[][] = candidates.map((c) => new Array(c.length).fill(-1));

  for (let j = 0; j < candidates[0].length; j++) {
    const s = candidates[0][j];
    const distNorm = (s - cumTargets[0]) / radius;
    dpCost[0][j] = stepCost(s) * 2.5 + 0.14 * distNorm * distNorm;
  }

  for (let b = 1; b < numBoundaries; b++) {
    const prevList = candidates[b - 1];
    const currList = candidates[b];
    const minGap = minSteps[b];
    for (let j = 0; j < currList.length; j++) {
      const s = currList[j];
      const distNorm = (s - cumTargets[b]) / radius;
      const localCost = stepCost(s) * 2.5 + 0.14 * distNorm * distNorm;
      let bestVal = Infinity;
      let bestIdx = -1;
      for (let p = 0; p < prevList.length; p++) {
        if (s - prevList[p] < minGap) continue;
        const val = dpCost[b - 1][p] + localCost;
        if (val < bestVal) {
          bestVal = val;
          bestIdx = p;
        }
      }
      dpCost[b][j] = bestVal;
      dpPrev[b][j] = bestIdx;
    }
  }

  // Fallback to proportional targets if any DP constraint failed
  let bestLastIdx = 0;
  let bestLastCost = Infinity;
  const lastRow = dpCost[numBoundaries - 1];
  for (let j = 0; j < lastRow.length; j++) {
    if (lastRow[j] < bestLastCost) {
      bestLastCost = lastRow[j];
      bestLastIdx = j;
    }
  }

  const chosenBoundaries: number[] = new Array(numBoundaries);
  if (!Number.isFinite(bestLastCost)) {
    for (let b = 0; b < numBoundaries; b++) {
      chosenBoundaries[b] = cumTargets[b] * stepFrames;
    }
  } else {
    let idx = bestLastIdx;
    for (let b = numBoundaries - 1; b >= 0; b--) {
      chosenBoundaries[b] = candidates[b][idx] * stepFrames;
      idx = dpPrev[b][idx];
    }
  }

  const frameBounds = [activeStart, ...chosenBoundaries, activeEnd];
  const results: Array<{ audioBase64: string; durationSec: number }> = [];

  for (let i = 0; i < lines.length; i++) {
    let f0 = frameBounds[i];
    let f1 = frameBounds[i + 1];
    const trimThresh = speechScale * 0.03;
    while (f0 < f1 - 8 && rms[f0] < trimThresh) f0++;
    while (f1 > f0 + 8 && rms[f1 - 1] < trimThresh) f1--;
    f0 = Math.max(frameBounds[i], f0 - 3);
    f1 = Math.min(frameBounds[i + 1], f1 + 4);

    const s0 = Math.max(0, f0 * frameLen);
    const s1 = Math.min(samples.length, Math.max(s0 + frameLen * 4, f1 * frameLen));
    results.push(encodePcm16Wav(samples.subarray(s0, s1), sampleRate));
  }

  return results;
}

interface TtsInputLine {
  id: string;
  speaker: 'A' | 'B';
  text: string;
  moodHint?: string;
}

interface TtsOutputLine {
  lineId: string;
  speaker: 'A' | 'B';
  text: string;
  audioBase64: string;
  durationSec: number;
}

async function synthesizeSingleSpeakerBatch(
  ai: GoogleGenAI,
  items: Array<{ line: TtsInputLine; spokenText: string; voiceName: string; cacheKey: string }>,
  styleDesc: string
): Promise<Array<{ audioBase64: string; durationSec: number }>> {
  const combinedText = items.map((m) => m.spokenText).join('\n\n');
  const voiceName = items[0].voiceName;

  const interaction = await enqueueTtsCall(() =>
    withRetry(() =>
      ai.interactions.create({
        model: 'gemini-3.8-flash-lite-tts',
        input: [
          {
            type: 'text',
            text: combinedText,
            annotations: [
              {
                type: 'speech_metadata',
                style: styleDesc,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'en-US',
              voice: voiceName,
            },
          ],
        },
      })
    )
  );

  const base64Audio = interaction.output_audio?.data;
  if (!base64Audio) {
    throw new Error('TTS model did not return audio data.');
  }

  return splitWavByLineTranscripts(
    base64Audio,
    items.map((m) => ({ text: m.spokenText }))
  );
}

async function synthesizeLinesBatch(
  lines: TtsInputLine[],
  charAVoice: string,
  charBVoice: string,
  defaultMoodHint?: string
): Promise<TtsOutputLine[]> {
  const ai = getAiClient('v1beta');
  const validVoices = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
  const voiceA = validVoices.has(charAVoice) ? charAVoice : 'Kore';
  const voiceB = validVoices.has(charBVoice) ? charBVoice : 'Puck';

  const styleDesc =
    defaultMoodHint ||
    'Natural, clear, conversational film dialogue spoken at a comfortable pace for English learners';

  const resolved: Array<TtsOutputLine | null> = new Array(lines.length).fill(null);
  const missing: Array<{
    origIndex: number;
    line: TtsInputLine;
    spokenText: string;
    voiceName: string;
    cacheKey: string;
  }> = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const spokenText = line.text.trim();
    if (!spokenText) {
      throw new Error('Empty dialogue line cannot be spoken.');
    }
    const voiceName = line.speaker === 'B' ? voiceB : voiceA;
    const cacheKey = `${voiceName}::${spokenText}`;
    const cached = ttsLineCache.get(cacheKey);
    if (cached) {
      resolved[i] = {
        lineId: line.id,
        speaker: line.speaker,
        text: spokenText,
        audioBase64: cached.audioBase64,
        durationSec: cached.durationSec,
      };
    } else {
      missing.push({ origIndex: i, line, spokenText, voiceName, cacheKey });
    }
  }

  if (missing.length > 0) {
    const hasSpeakerA = missing.some((m) => m.line.speaker === 'A');
    const hasSpeakerB = missing.some((m) => m.line.speaker === 'B');
    const useMultiSpeaker = missing.length > 1 && hasSpeakerA && hasSpeakerB;

    let slicedClips: Array<{ audioBase64: string; durationSec: number }> | null = null;

    if (useMultiSpeaker) {
      try {
        // Synthesize ALL speakers & ALL lines across the film in 1 SINGLE Gemini API call
        const interaction = await enqueueTtsCall(() =>
          withRetry(() =>
            ai.interactions.create({
              model: 'gemini-3.8-flash-tts',
              input: missing.map((m) => {
                const speakerTag = m.line.speaker === 'B' ? 'SpeakerB' : 'SpeakerA';
                return {
                  type: 'text' as const,
                  text: `${speakerTag}: ${m.spokenText}`,
                  annotations: [
                    {
                      type: 'speech_metadata' as const,
                      speaker: speakerTag,
                      style: m.line.moodHint || styleDesc,
                    },
                  ],
                };
              }),
              response_format: { type: 'audio' },
              generation_config: {
                speech_config: {
                  speakers: [
                    { speaker: 'SpeakerA', voice: voiceA },
                    { speaker: 'SpeakerB', voice: voiceB },
                  ],
                },
              },
            })
          )
        );

        const base64Audio = interaction.output_audio?.data;
        if (!base64Audio) {
          throw new Error('Multi-speaker TTS did not return audio data.');
        }

        slicedClips = splitWavByLineTranscripts(
          base64Audio,
          missing.map((m) => ({ text: m.spokenText }))
        );
      } catch (multiErr) {
        const msg = multiErr instanceof Error ? multiErr.message : String(multiErr);
        // Never fallback-retry on rate limits (429); let client do a clean cooldown wait
        if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
          throw multiErr;
        }

        // Fallback: at most 1 call per speaker (<= 2 calls total) on non-rate-limit errors
        const groupA = missing.filter((m) => m.line.speaker === 'A');
        const groupB = missing.filter((m) => m.line.speaker === 'B');
        const clipsA = groupA.length > 0 ? await synthesizeSingleSpeakerBatch(ai, groupA, styleDesc) : [];
        const clipsB = groupB.length > 0 ? await synthesizeSingleSpeakerBatch(ai, groupB, styleDesc) : [];

        let ptrA = 0;
        let ptrB = 0;
        slicedClips = missing.map((m) => (m.line.speaker === 'B' ? clipsB[ptrB++] : clipsA[ptrA++]));
      }
    } else {
      slicedClips = await synthesizeSingleSpeakerBatch(ai, missing, styleDesc);
    }

    for (let k = 0; k < missing.length; k++) {
      const item = missing[k];
      const clip = slicedClips[k];
      if (!clip) {
        throw new Error('Failed to split synthesized speech for dialogue line.');
      }

      if (ttsLineCache.size > 200) {
        const oldestKey = ttsLineCache.keys().next().value;
        if (oldestKey) ttsLineCache.delete(oldestKey);
      }
      ttsLineCache.set(item.cacheKey, clip);

      resolved[item.origIndex] = {
        lineId: item.line.id,
        speaker: item.line.speaker,
        text: item.spokenText,
        audioBase64: clip.audioBase64,
        durationSec: clip.durationSec,
      };
    }
  }

  return resolved.filter((r): r is TtsOutputLine => r !== null);
}

app.post('/api/tts/film', async (req: Request, res: Response) => {
  try {
    const {
      lines,
      charAVoice,
      charBVoice,
      moodHint,
    }: {
      lines: TtsInputLine[];
      charAVoice: string;
      charBVoice: string;
      moodHint?: string;
    } = req.body ?? {};

    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'No dialogue lines provided to synthesize.' });
      return;
    }

    const lineAudios = await synthesizeLinesBatch(lines, charAVoice, charBVoice, moodHint);
    res.json({ lineAudios });
  } catch (err) {
    const { status, message, retryAfterSec } = getFriendlyError(err);
    res.status(status).json({
      error: message,
      status,
      path: req.originalUrl,
      ...(retryAfterSec ? { retryAfterSec } : {}),
    });
  }
});

app.post('/api/tts/beat', async (req: Request, res: Response) => {
  try {
    const {
      beatNumber,
      lines,
      charAVoice,
      charBVoice,
      moodHint,
    }: {
      beatNumber: number;
      lines: TtsInputLine[];
      charAVoice: string;
      charBVoice: string;
      moodHint?: string;
    } = req.body ?? {};

    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({
        error: `Beat ${beatNumber ?? ''} has no English lines to speak.`,
        status: 400,
        path: req.originalUrl,
      });
      return;
    }

    const lineAudios = await synthesizeLinesBatch(lines, charAVoice, charBVoice, moodHint);
    res.json({ lineAudios });
  } catch (err) {
    const { status, message, retryAfterSec } = getFriendlyError(err);
    res.status(status).json({
      error: message,
      status,
      path: req.originalUrl,
      ...(retryAfterSec ? { retryAfterSec } : {}),
    });
  }
});

// Ensure unmatched /api/* routes and Express errors always return JSON, never HTML
app.use('/api', (req: Request, res: Response) => {
  res.status(404).json({
    error: `API endpoint not found: ${req.method} ${req.originalUrl}`,
    status: 404,
    path: req.originalUrl,
  });
});

app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
  if (req.path.startsWith('/api')) {
    const { status, message } = getFriendlyError(err);
    res.status(status).json({ error: message, status, path: req.originalUrl });
    return;
  }
  next(err);
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Let's Make Movie! server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
