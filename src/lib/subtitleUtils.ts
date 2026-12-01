import { ExpressionItem, StoryboardBeat } from '../types';

export function countWords(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).filter(Boolean).length;
}

export function countStoryboardWords(beats: StoryboardBeat[]): number {
  return beats.reduce((total, beat) => {
    const beatWords = beat.lines.reduce((acc, line) => acc + countWords(line.text), 0);
    return total + beatWords;
  }, 0);
}

export function getMatchedExpressions(
  beats: StoryboardBeat[],
  expressions: ExpressionItem[]
): { matchedIds: string[]; missing: ExpressionItem[] } {
  const fullDialogue = beats
    .flatMap((b) => b.lines.map((l) => l.text))
    .join('\n');
  const fullSubtitles = beats
    .flatMap((b) => b.subtitles)
    .join('\n');

  const matchedIds: string[] = [];
  const missing: ExpressionItem[] = [];

  for (const exp of expressions) {
    const target = exp.english.trim();
    if (!target) continue;
    if (fullDialogue.includes(target) && fullSubtitles.includes(target)) {
      matchedIds.push(exp.id);
    } else {
      missing.push(exp);
    }
  }

  return { matchedIds, missing };
}

export interface TextSegment {
  text: string;
  matchedExpression?: ExpressionItem;
}

/**
 * Splits a line of text into segments so any exact expression matches
 * can be highlighted visually in the UI.
 */
export function splitWithExpressionHighlights(
  text: string,
  expressions: ExpressionItem[]
): TextSegment[] {
  const validExps = expressions
    .filter((e) => e.english.trim().length > 0)
    .sort((a, b) => b.english.length - a.english.length);

  if (!text || validExps.length === 0) {
    return [{ text }];
  }

  const segments: TextSegment[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    let earliestIdx = -1;
    let earliestExp: ExpressionItem | undefined;

    for (const exp of validExps) {
      const idx = text.indexOf(exp.english.trim(), cursor);
      if (idx !== -1 && (earliestIdx === -1 || idx < earliestIdx)) {
        earliestIdx = idx;
        earliestExp = exp;
      }
    }

    if (earliestIdx === -1 || !earliestExp) {
      segments.push({ text: text.slice(cursor) });
      break;
    }

    if (earliestIdx > cursor) {
      segments.push({ text: text.slice(cursor, earliestIdx) });
    }

    const matchLen = earliestExp.english.trim().length;
    segments.push({
      text: text.slice(earliestIdx, earliestIdx + matchLen),
      matchedExpression: earliestExp,
    });
    cursor = earliestIdx + matchLen;
  }

  return segments;
}

export interface TimedSubtitleCaption {
  lines: [string] | [string, string];
  startSec: number;
  endSec: number;
  speaker: 'A' | 'B';
  words: Array<{ word: string; startSec: number; endSec: number }>;
}

/**
 * Wraps a spoken sentence into clean captions of at most 2 lines (~38 chars/line)
 * and maps every word proportionally across the exact audio duration.
 */
export function buildWordSyncedCaptions(
  text: string,
  speaker: 'A' | 'B',
  lineStartSec: number,
  lineDurationSec: number
): TimedSubtitleCaption[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const maxCharsPerLine = 38;
  const maxWordsPerCaption = 12;

  // Group words into 1-or-2-line caption chunks
  const chunks: Array<{ lines: [string] | [string, string]; words: string[] }> = [];
  let idx = 0;

  while (idx < words.length) {
    let line1 = '';
    let line2 = '';
    const chunkWords: string[] = [];

    while (idx < words.length && chunkWords.length < maxWordsPerCaption) {
      const nextWord = words[idx];
      const candidate1 = line1 ? `${line1} ${nextWord}` : nextWord;
      if (candidate1.length <= maxCharsPerLine) {
        line1 = candidate1;
        chunkWords.push(nextWord);
        idx++;
      } else {
        break;
      }
    }

    // If a single word is longer than maxCharsPerLine, still take it
    if (line1 === '' && idx < words.length) {
      line1 = words[idx];
      chunkWords.push(words[idx]);
      idx++;
    }

    while (idx < words.length && chunkWords.length < maxWordsPerCaption) {
      const nextWord = words[idx];
      const candidate2 = line2 ? `${line2} ${nextWord}` : nextWord;
      if (candidate2.length <= maxCharsPerLine) {
        line2 = candidate2;
        chunkWords.push(nextWord);
        idx++;
      } else {
        break;
      }
    }

    chunks.push({
      lines: line2 ? [line1, line2] : [line1],
      words: chunkWords,
    });
  }

  // Weight duration by character length + slight weight per word so timing matches speech rhythm
  const wordWeights = words.map((w) => Math.max(2, w.length + 1));
  const totalWeight = wordWeights.reduce((a, b) => a + b, 0);

  let wordCursor = 0;
  let timeCursor = lineStartSec;
  const captions: TimedSubtitleCaption[] = [];

  for (const chunk of chunks) {
    const chunkStart = timeCursor;
    const timedWords: Array<{ word: string; startSec: number; endSec: number }> = [];

    for (const w of chunk.words) {
      const weight = wordWeights[wordCursor] ?? 3;
      const wDur = (weight / totalWeight) * lineDurationSec;
      const wStart = timeCursor;
      const wEnd = timeCursor + wDur;
      timedWords.push({ word: w, startSec: wStart, endSec: wEnd });
      timeCursor = wEnd;
      wordCursor++;
    }

    captions.push({
      lines: chunk.lines,
      startSec: chunkStart,
      endSec: timeCursor,
      speaker,
      words: timedWords,
    });
  }

  return captions;
}

function formatSrtTime(totalSeconds: number): string {
  const clamped = Math.max(0, totalSeconds);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const pad3 = (n: number) => String(n).padStart(3, '0');
  return `${pad2(hours)}:${pad2(mins)}:${pad2(secs)},${pad3(ms)}`;
}

export function generateSrtContent(captions: TimedSubtitleCaption[]): string {
  return captions
    .map((cap, index) => {
      return `${index + 1}\n${formatSrtTime(cap.startSec)} --> ${formatSrtTime(cap.endSec)}\n${cap.lines.join('\n')}`;
    })
    .join('\n\n');
}
