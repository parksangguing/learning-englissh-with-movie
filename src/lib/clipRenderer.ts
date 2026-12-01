import { BeatMediaClip, CharacterMood, CharacterSpec, SceneConfig, StoryboardBeat, VisualStyle } from '../types';
import { buildWordSyncedCaptions, TimedSubtitleCaption } from './subtitleUtils';
import { ThreeFilmDirector } from './threeFilmScene';

export interface ScheduledLine {
  lineId: string;
  beatIndex: number;
  speaker: 'A' | 'B';
  text: string;
  startSec: number;
  endSec: number;
  audioBuffer: AudioBuffer;
  playbackRate?: number;
}

export interface ScheduledBeat {
  beatIndex: number;
  beat: StoryboardBeat;
  startSec: number;
  endSec: number;
  lines: ScheduledLine[];
}

export interface MasterTimeline {
  beats: ScheduledBeat[];
  lines: ScheduledLine[];
  captions: TimedSubtitleCaption[];
  contentDurationSec: number;
  totalDurationSec: number; // includes optional credit slate at the end
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

export async function decodeBeatClipsAndBuildTimeline(
  beats: StoryboardBeat[],
  clips: BeatMediaClip[],
  audioCtx: AudioContext,
  includeCreditSlate = true
): Promise<MasterTimeline> {
  const TARGET_TOTAL_SEC = 30.0;

  // 1. Decode all audio buffers first so we know exact total speech duration
  const decodedBeats: Array<{
    beat: StoryboardBeat;
    items: Array<{
      lineId: string;
      speaker: 'A' | 'B';
      text: string;
      audioBuffer: AudioBuffer;
    }>;
  }> = [];

  let totalSpeechSec = 0;
  let totalIntraLineGaps = 0;

  for (const beat of beats) {
    const clip = clips.find((c) => c.beatNumber === beat.beatNumber);
    const items: Array<{
      lineId: string;
      speaker: 'A' | 'B';
      text: string;
      audioBuffer: AudioBuffer;
    }> = [];

    if (clip && clip.lineAudios.length > 0) {
      for (const la of clip.lineAudios) {
        const rawBuf = base64ToArrayBuffer(la.audioBase64);
        const decoded = await audioCtx.decodeAudioData(rawBuf.slice(0));
        totalSpeechSec += decoded.duration;
        items.push({
          lineId: la.lineId,
          speaker: la.speaker,
          text: la.text,
          audioBuffer: decoded,
        });
      }
      if (items.length > 1) {
        totalIntraLineGaps += items.length - 1;
      }
    }
    decodedBeats.push({ beat, items });
  }

  // 2. Choose gentle pacing & credit duration so totalDurationSec equals 30.0s cleanly
  let creditSec = includeCreditSlate ? 1.8 : 0;
  let targetContentSec = TARGET_TOTAL_SEC - creditSec;

  const minOpenBreath = 0.14;
  const minLineGap = 0.12;
  const minCloseBreath = 0.18;
  const minTotalGaps =
    beats.length * (minOpenBreath + minCloseBreath) + totalIntraLineGaps * minLineGap;

  let playbackRate = 1.0;
  if (totalSpeechSec + minTotalGaps > targetContentSec) {
    if (includeCreditSlate) {
      creditSec = 1.2;
      targetContentSec = TARGET_TOTAL_SEC - creditSec;
    }
    if (totalSpeechSec + minTotalGaps > targetContentSec) {
      const availableForSpeech = Math.max(12, targetContentSec - minTotalGaps);
      playbackRate = Math.min(1.22, totalSpeechSec / availableForSpeech);
    }
  }

  const scaledSpeechSec = totalSpeechSec / playbackRate;
  const remainingSlack = Math.max(0, targetContentSec - (scaledSpeechSec + minTotalGaps));

  // Distribute comfortable slack across beat holds & line pauses, keeping credit slate 1.2s-2.4s
  const extraBeatHold = Math.min(0.65 * beats.length, remainingSlack * 0.65) / beats.length;
  const extraLineGap =
    totalIntraLineGaps > 0
      ? Math.min(0.18 * totalIntraLineGaps, remainingSlack * 0.2) / totalIntraLineGaps
      : 0;

  const openBreath = minOpenBreath + extraBeatHold * 0.3;
  const closeBreath = minCloseBreath + extraBeatHold * 0.7;
  const lineGap = minLineGap + extraLineGap;

  const scheduledBeats: ScheduledBeat[] = [];
  const allLines: ScheduledLine[] = [];
  const allCaptions: TimedSubtitleCaption[] = [];

  let cursor = 0;

  for (let bIdx = 0; bIdx < decodedBeats.length; bIdx++) {
    const { beat, items } = decodedBeats[bIdx];
    const beatStart = cursor;
    cursor += openBreath;

    const beatLines: ScheduledLine[] = [];

    for (let lIdx = 0; lIdx < items.length; lIdx++) {
      const item = items[lIdx];
      const effectiveDuration = item.audioBuffer.duration / playbackRate;
      const lineStart = cursor;
      const lineEnd = lineStart + effectiveDuration;

      const scheduledLine: ScheduledLine = {
        lineId: item.lineId,
        beatIndex: bIdx,
        speaker: item.speaker,
        text: item.text,
        startSec: lineStart,
        endSec: lineEnd,
        audioBuffer: item.audioBuffer,
        playbackRate,
      };
      beatLines.push(scheduledLine);
      allLines.push(scheduledLine);

      const caps = buildWordSyncedCaptions(item.text, item.speaker, lineStart, effectiveDuration);
      allCaptions.push(...caps);

      cursor = lineEnd + (lIdx < items.length - 1 ? lineGap : 0);
    }

    cursor += closeBreath;

    scheduledBeats.push({
      beatIndex: bIdx,
      beat,
      startSec: beatStart,
      endSec: cursor,
      lines: beatLines,
    });
  }

  // Top up the last beat if speech was short so content + credit is exactly 30.0s
  let contentDurationSec = Math.max(cursor, 1);
  if (includeCreditSlate) {
    const minContentForCredit = TARGET_TOTAL_SEC - 2.4;
    if (contentDurationSec < minContentForCredit) {
      const pad = minContentForCredit - contentDurationSec;
      contentDurationSec = minContentForCredit;
      if (scheduledBeats.length > 0) {
        scheduledBeats[scheduledBeats.length - 1].endSec = contentDurationSec;
      }
      // Subtle extension is silent tail on the closing beat before credits
      void pad;
    }
  } else if (contentDurationSec < TARGET_TOTAL_SEC) {
    contentDurationSec = TARGET_TOTAL_SEC;
    if (scheduledBeats.length > 0) {
      scheduledBeats[scheduledBeats.length - 1].endSec = contentDurationSec;
    }
  }

  const totalDurationSec = TARGET_TOTAL_SEC;

  return {
    beats: scheduledBeats,
    lines: allLines,
    captions: allCaptions,
    contentDurationSec,
    totalDurationSec,
  };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  scene: SceneConfig,
  beat: StoryboardBeat,
  localT: number
) {
  const style: VisualStyle = scene.style;
  const placeLower = scene.place.toLowerCase();
  const isCafe = placeLower.includes('cafe') || placeLower.includes('coffee') || beat.visualCue.propType === 'cafe_table';
  const isRooftop = placeLower.includes('rooftop') || placeLower.includes('city') || beat.visualCue.propType === 'rooftop_sunset';

  // Sky / Ambient Gradient tuned per style & beat
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.72);
  if (isCafe) {
    skyGrad.addColorStop(0, style === 'live_action' ? '#D5CBC0' : '#E7DED2');
    skyGrad.addColorStop(1, '#F3ECE2');
  } else if (isRooftop || beat.beatNumber === 4) {
    skyGrad.addColorStop(0, style === '3d_animation' ? '#CBE2DF' : '#C9D8D8');
    skyGrad.addColorStop(0.65, '#F4E5CE');
    skyGrad.addColorStop(1, '#F8EFE0');
  } else if (beat.beatNumber === 3) {
    skyGrad.addColorStop(0, '#D4E2DD');
    skyGrad.addColorStop(1, '#ECEFE6');
  } else {
    skyGrad.addColorStop(0, style === '3d_animation' ? '#D6ECE7' : '#D9E5DF');
    skyGrad.addColorStop(1, '#F4F2E8');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // Soft sun / warm atmospheric glow
  const sunX = w * (0.72 + Math.sin(localT * 0.4) * 0.02);
  const sunY = h * (beat.beatNumber === 4 ? 0.24 : 0.28);
  const sunGrad = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 220);
  sunGrad.addColorStop(0, 'rgba(255, 244, 214, 0.95)');
  sunGrad.addColorStop(0.35, 'rgba(255, 232, 185, 0.38)');
  sunGrad.addColorStop(1, 'rgba(255, 232, 185, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h);

  if (isCafe) {
    // Cozy warm cafe interior wall & rainy window
    ctx.fillStyle = '#EFE7DB';
    ctx.fillRect(0, 0, w, h * 0.75);

    // Big cafe window
    ctx.fillStyle = '#C9D6D5';
    drawRoundedRect(ctx, w * 0.14, h * 0.1, w * 0.72, h * 0.48, 18);
    ctx.fill();
    ctx.strokeStyle = '#8E7968';
    ctx.lineWidth = 10;
    ctx.stroke();

    // Window mullions
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.1);
    ctx.lineTo(w * 0.5, h * 0.58);
    ctx.stroke();

    // Soft raindrops on window
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 16; i++) {
      const rx = w * 0.18 + ((i * 57) % (w * 0.64));
      const ry = h * 0.14 + (((localT * 90 + i * 43) % (h * 0.4)));
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 4, ry + 14);
      ctx.stroke();
    }

    // Wooden cafe floor & table
    ctx.fillStyle = '#D7C4B0';
    ctx.fillRect(0, h * 0.72, w, h * 0.28);
    ctx.fillStyle = '#A47E5C';
    drawRoundedRect(ctx, w * 0.35, h * 0.68, w * 0.3, 24, 10);
    ctx.fill();
    return;
  }

  if (isRooftop) {
    // Soft city skyline silhouettes in distance
    const buildings = [0.06, 0.16, 0.27, 0.4, 0.55, 0.68, 0.8, 0.9];
    buildings.forEach((bx, idx) => {
      const bh = h * (0.24 + (idx % 3) * 0.08);
      ctx.fillStyle = idx % 2 === 0 ? '#BCC8C4' : '#AEBDB8';
      ctx.fillRect(w * bx, h * 0.68 - bh, w * 0.09, bh);
    });
    // Rooftop terrace floor & railing
    ctx.fillStyle = '#D9D6CE';
    ctx.fillRect(0, h * 0.68, w, h * 0.32);
    ctx.strokeStyle = '#7E8A84';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.56);
    ctx.lineTo(w, h * 0.56);
    ctx.stroke();
    return;
  }

  // Rolling countryside clouds
  ctx.fillStyle = style === '3d_animation' ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.65)';
  for (let c = 0; c < 3; c++) {
    const cx = ((w * (0.2 + c * 0.33) + localT * (8 + c * 3)) % (w + 180)) - 90;
    const cy = h * (0.16 + (c % 2) * 0.07);
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.arc(cx + 30, cy - 10, 42, 0, Math.PI * 2);
    ctx.arc(cx + 66, cy, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  // Distant sage hills
  ctx.fillStyle = style === 'realistic' ? '#A4BBA7' : '#B8CEBC';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.64);
  ctx.quadraticCurveTo(w * 0.28, h * 0.48, w * 0.56, h * 0.61);
  ctx.quadraticCurveTo(w * 0.82, h * 0.5, w, h * 0.59);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Midground meadow
  ctx.fillStyle = style === 'live_action' ? '#7E9E7A' : '#8BAE87';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.71);
  ctx.quadraticCurveTo(w * 0.45, h * 0.62, w, h * 0.72);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Foreground soft grass strip
  ctx.fillStyle = '#73976E';
  ctx.fillRect(0, h * 0.76, w, h * 0.24);

  // Wooden fence along midground
  ctx.strokeStyle = '#9D7B59';
  ctx.fillStyle = '#A88460';
  for (let fx = 60; fx < w; fx += 96) {
    drawRoundedRect(ctx, fx, h * 0.61, 14, 72, 4);
    ctx.fill();
  }
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.64);
  ctx.lineTo(w, h * 0.64);
  ctx.moveTo(0, h * 0.68);
  ctx.lineTo(w, h * 0.68);
  ctx.stroke();

  // Cozy farmhouse in background (left or center depending on beat)
  const propType = beat.visualCue.propType;
  if (propType === 'building_house') {
    // Beat 4: Brand new house rising cleanly right in the center!
    const buildProgress = Math.min(1, localT / 2.2);
    const houseX = w * 0.5 - 115;
    const houseY = h * 0.42 + (1 - buildProgress) * 30;

    ctx.save();
    ctx.globalAlpha = 0.25 + buildProgress * 0.75;
    // Cottage body
    ctx.fillStyle = '#E8D5BA';
    drawRoundedRect(ctx, houseX, houseY + 55, 230, 130, 8);
    ctx.fill();
    ctx.strokeStyle = '#8F6B4A';
    ctx.lineWidth = 4;
    ctx.stroke();
    // Warm roof
    ctx.fillStyle = '#C46D4E';
    ctx.beginPath();
    ctx.moveTo(houseX - 24, houseY + 62);
    ctx.lineTo(houseX + 115, houseY - 12);
    ctx.lineTo(houseX + 254, houseY + 62);
    ctx.closePath();
    ctx.fill();
    // Warm glowing window & door
    ctx.fillStyle = '#FCE6A4';
    drawRoundedRect(ctx, houseX + 32, houseY + 86, 52, 44, 6);
    ctx.fill();
    ctx.fillStyle = '#7E5A3C';
    drawRoundedRect(ctx, houseX + 128, houseY + 95, 48, 90, 6);
    ctx.fill();
    ctx.restore();
  } else {
    // Subtle small farmhouse on far left horizon
    ctx.fillStyle = '#E6D6C0';
    drawRoundedRect(ctx, w * 0.08, h * 0.51, 110, 68, 5);
    ctx.fill();
    ctx.fillStyle = '#B86B52';
    ctx.beginPath();
    ctx.moveTo(w * 0.07, h * 0.52);
    ctx.lineTo(w * 0.08 + 55, h * 0.45);
    ctx.lineTo(w * 0.08 + 122, h * 0.52);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFriendlyZombie(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  t: number,
  scared: boolean
) {
  ctx.save();
  const jitterX = scared ? Math.sin(t * 16) * 3 : 0;
  const stepBack = scared ? Math.min(48, t * 14) : 0;
  ctx.translate(x + jitterX + stepBack, y);
  ctx.scale(scale, scale);

  // Soft shadow
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath();
  ctx.ellipse(0, 74, 28, 8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cute family-friendly rounded pastel-green zombie body
  ctx.fillStyle = '#6E8479';
  drawRoundedRect(ctx, -24, 2, 48, 66, 14);
  ctx.fill();

  // Head
  ctx.fillStyle = '#9BC29E';
  ctx.beginPath();
  ctx.arc(0, -18, 26, 0, Math.PI * 2);
  ctx.fill();

  // Messy tuft of hair
  ctx.fillStyle = '#4A5D52';
  ctx.beginPath();
  ctx.arc(-8, -40, 10, 0, Math.PI * 2);
  ctx.arc(6, -42, 9, 0, Math.PI * 2);
  ctx.fill();

  // Wide comic surprised eyes
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(-9, -20, 7, 0, Math.PI * 2);
  ctx.arc(9, -20, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1F2924';
  ctx.beginPath();
  ctx.arc(-10, -20, 3, 0, Math.PI * 2);
  ctx.arc(8, -20, 3, 0, Math.PI * 2);
  ctx.fill();

  // Comical "O" mouth when scared
  ctx.fillStyle = '#3B4D42';
  ctx.beginPath();
  ctx.ellipse(0, -4, 6, scared ? 7 : 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Comic sweat drop
  if (scared) {
    ctx.fillStyle = '#BFE7F5';
    ctx.beginPath();
    ctx.moveTo(26, -34);
    ctx.quadraticCurveTo(34, -22, 26, -18);
    ctx.quadraticCurveTo(18, -22, 26, -34);
    ctx.fill();
  }

  ctx.restore();
}

function drawCharacter(
  ctx: CanvasRenderingContext2D,
  char: CharacterSpec,
  x: number,
  y: number,
  scale: number,
  facing: 1 | -1,
  mood: CharacterMood,
  isSpeaking: boolean,
  style: VisualStyle,
  t: number,
  props: {
    holdEmptyBasket?: boolean;
    showCuteBandage?: boolean;
  }
) {
  ctx.save();
  const bounce = style === '3d_animation' ? Math.sin(t * (isSpeaking ? 7 : 2.6)) * 3 : Math.sin(t * 2) * 1.2;
  ctx.translate(x, y + bounce);
  ctx.scale(scale, scale);

  // Ground contact shadow
  ctx.fillStyle = 'rgba(22, 34, 28, 0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 128, 42, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.fillStyle = '#3E4B47';
  drawRoundedRect(ctx, -22, 74, 17, 50, 8);
  ctx.fill();
  drawRoundedRect(ctx, 5, 74, 17, 50, 8);
  ctx.fill();

  // Shoes
  ctx.fillStyle = '#2B302E';
  drawRoundedRect(ctx, -26, 116, 24, 13, 6);
  ctx.fill();
  drawRoundedRect(ctx, 2, 116, 24, 13, 6);
  ctx.fill();

  // Torso / Consistent Outfit
  ctx.fillStyle = char.outfitColor;
  drawRoundedRect(ctx, -34, -8, 68, 88, style === '3d_animation' ? 24 : 16);
  ctx.fill();

  if (style === '3d_animation') {
    const bodySheen = ctx.createRadialGradient(-14, 14, 6, 0, 32, 55);
    bodySheen.addColorStop(0, 'rgba(255,255,255,0.28)');
    bodySheen.addColorStop(1, 'rgba(0,0,0,0.08)');
    ctx.fillStyle = bodySheen;
    drawRoundedRect(ctx, -34, -8, 68, 88, 24);
    ctx.fill();
  }

  // Inner collar / accent shirt
  ctx.fillStyle = char.accentColor;
  ctx.beginPath();
  ctx.moveTo(-14, -8);
  ctx.lineTo(0, 14);
  ctx.lineTo(14, -8);
  ctx.closePath();
  ctx.fill();

  // Left & Right Arms
  const armGesture = isSpeaking ? Math.sin(t * 9) * 0.14 : Math.sin(t * 2.2) * 0.04;
  ctx.save();
  ctx.translate(-34, 6);
  ctx.rotate(armGesture);
  ctx.fillStyle = char.outfitColor;
  drawRoundedRect(ctx, -12, 0, 16, 56, 8);
  ctx.fill();
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(-4, 58, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(34, 6);
  ctx.rotate(-armGesture * 1.2);
  ctx.fillStyle = char.outfitColor;
  drawRoundedRect(ctx, -4, 0, 16, 56, 8);
  ctx.fill();
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(4, 58, 9, 0, Math.PI * 2);
  ctx.fill();

  // Optional comical bandage on arm for Beat 2 zombie bite
  if (props.showCuteBandage) {
    ctx.fillStyle = '#FFFFFF';
    drawRoundedRect(ctx, -6, 28, 19, 12, 3);
    ctx.fill();
    ctx.strokeStyle = '#C46D4E';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();

  // Optional empty basket for Beat 2
  if (props.holdEmptyBasket) {
    ctx.save();
    ctx.translate(facing * 36, 48);
    ctx.fillStyle = '#C89D6C';
    drawRoundedRect(ctx, -22, 0, 44, 26, 8);
    ctx.fill();
    ctx.strokeStyle = '#8F6840';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 18, Math.PI, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Head
  const headR = style === '3d_animation' ? 35 : 32;
  ctx.fillStyle = char.skinTone;
  ctx.beginPath();
  ctx.arc(0, -44, headR, 0, Math.PI * 2);
  ctx.fill();

  if (style === '3d_animation') {
    const faceGlow = ctx.createRadialGradient(-10, -56, 4, 0, -44, headR);
    faceGlow.addColorStop(0, 'rgba(255,255,255,0.28)');
    faceGlow.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = faceGlow;
    ctx.beginPath();
    ctx.arc(0, -44, headR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hair
  ctx.fillStyle = char.hairColor;
  if (char.hairStyle === 'bob') {
    ctx.beginPath();
    ctx.arc(0, -49, headR + 3, Math.PI * 0.9, Math.PI * 2.1);
    ctx.fill();
    drawRoundedRect(ctx, -headR - 2, -52, 12, 40, 6);
    ctx.fill();
    drawRoundedRect(ctx, headR - 10, -52, 12, 40, 6);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, -52, headR + 1, Math.PI * 0.95, Math.PI * 2.05);
    ctx.fill();
  }

  // Eyes (with natural periodic blink)
  const blinkPhase = (t * 0.7 + (char.id === 'A' ? 0 : 1.7)) % 3.8;
  const isBlinking = blinkPhase > 3.65;
  const eyeOffsetX = facing * 4;

  ctx.fillStyle = '#1F2924';
  if (isBlinking) {
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#1F2924';
    ctx.beginPath();
    ctx.moveTo(-14 + eyeOffsetX, -44);
    ctx.lineTo(-6 + eyeOffsetX, -44);
    ctx.moveTo(6 + eyeOffsetX, -44);
    ctx.lineTo(14 + eyeOffsetX, -44);
    ctx.stroke();
  } else {
    const eyeR = mood === 'surprised' ? 4.8 : 3.8;
    ctx.beginPath();
    ctx.arc(-10 + eyeOffsetX, -44, eyeR, 0, Math.PI * 2);
    ctx.arc(10 + eyeOffsetX, -44, eyeR, 0, Math.PI * 2);
    ctx.fill();
    // Catchlight
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(-11 + eyeOffsetX, -45.5, 1.3, 0, Math.PI * 2);
    ctx.arc(9 + eyeOffsetX, -45.5, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expressive Eyebrows
  ctx.strokeStyle = char.hairColor;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  if (mood === 'worried') {
    ctx.moveTo(-16 + eyeOffsetX, -52);
    ctx.lineTo(-6 + eyeOffsetX, -55);
    ctx.moveTo(6 + eyeOffsetX, -55);
    ctx.lineTo(16 + eyeOffsetX, -52);
  } else if (mood === 'surprised') {
    ctx.moveTo(-15 + eyeOffsetX, -57);
    ctx.lineTo(-6 + eyeOffsetX, -58);
    ctx.moveTo(6 + eyeOffsetX, -58);
    ctx.lineTo(15 + eyeOffsetX, -57);
  } else {
    ctx.moveTo(-15 + eyeOffsetX, -53);
    ctx.lineTo(-6 + eyeOffsetX, -53);
    ctx.moveTo(6 + eyeOffsetX, -53);
    ctx.lineTo(15 + eyeOffsetX, -53);
  }
  ctx.stroke();

  // Mouth (animated lip-sync while speaking!)
  const mouthOpen = isSpeaking ? 3 + Math.abs(Math.sin(t * 17)) * 7 : 0;
  ctx.fillStyle = '#8F463B';
  ctx.strokeStyle = '#6D352C';
  ctx.lineWidth = 2.4;

  if (isSpeaking) {
    ctx.beginPath();
    ctx.ellipse(eyeOffsetX, -27, 6.5, mouthOpen * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'happy' || mood === 'warm' || mood === 'hopeful') {
    ctx.beginPath();
    ctx.arc(eyeOffsetX, -30, 7.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
  } else if (mood === 'surprised') {
    ctx.beginPath();
    ctx.ellipse(eyeOffsetX, -27, 4.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (mood === 'worried') {
    ctx.beginPath();
    ctx.arc(eyeOffsetX, -22, 7, 1.2 * Math.PI, 1.8 * Math.PI);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-6 + eyeOffsetX, -27);
    ctx.lineTo(6 + eyeOffsetX, -27);
    ctx.stroke();
  }

  // Soft blush
  ctx.fillStyle = 'rgba(218, 126, 108, 0.25)';
  ctx.beginPath();
  ctx.ellipse(-17 + eyeOffsetX, -35, 5, 3, 0, 0, Math.PI * 2);
  ctx.ellipse(17 + eyeOffsetX, -35, 5, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle character name label gently above head on Beat 1 intro only? No, keep video clean & cinematic!
  ctx.restore();
}

function drawBurnedInSubtitles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  activeCaption: TimedSubtitleCaption | null,
  currentTimeSec: number
) {
  if (!activeCaption) return;

  // Measured contrast scrim at bottom of frame
  const scrimGrad = ctx.createLinearGradient(0, h * 0.72, 0, h);
  scrimGrad.addColorStop(0, 'rgba(12, 16, 14, 0)');
  scrimGrad.addColorStop(0.55, 'rgba(12, 16, 14, 0.58)');
  scrimGrad.addColorStop(1, 'rgba(12, 16, 14, 0.78)');
  ctx.fillStyle = scrimGrad;
  ctx.fillRect(0, h * 0.72, w, h * 0.28);

  const lines = activeCaption.lines.slice(0, 2); // strictly max 2 lines
  ctx.font = '700 32px "Plus Jakarta Sans", "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lineHeight = 44;
  const startY = h - 54 - (lines.length - 1) * lineHeight;

  // Map word timings cleanly across the 2 lines
  let wordGlobalIdx = 0;

  lines.forEach((lineText, idx) => {
    const y = startY + idx * lineHeight;
    const wordsInLine = lineText.split(' ');
    const fullWidth = ctx.measureText(lineText).width;
    let xCursor = w / 2 - fullWidth / 2;

    for (let wIdx = 0; wIdx < wordsInLine.length; wIdx++) {
      const wordStr = wordsInLine[wIdx];
      const wordObj = activeCaption.words[wordGlobalIdx];
      wordGlobalIdx++;

      const displayPiece = wIdx < wordsInLine.length - 1 ? `${wordStr} ` : wordStr;
      const pieceWidth = ctx.measureText(displayPiece).width;

      const isActiveWord =
        wordObj && currentTimeSec >= wordObj.startSec && currentTimeSec <= wordObj.endSec;

      ctx.save();
      ctx.textAlign = 'left';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(12, 16, 14, 0.92)';
      ctx.strokeText(displayPiece, xCursor, y);

      // White bold text (softly brightened/highlighted on current spoken word for word-for-word clarity)
      ctx.fillStyle = isActiveWord ? '#FFF6C7' : '#FFFFFF';
      ctx.fillText(displayPiece, xCursor, y);
      ctx.restore();

      xCursor += pieceWidth;
    }
  });
}

function drawCreditSlate(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  creatorName: string
) {
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#23362F');
  grad.addColorStop(1, '#1A2722');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  ctx.fillStyle = '#D7E5DE';
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText("Let's Make Movie! Short Film", w / 2, h / 2 - 36);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 34px "Outfit", "Noto Sans KR", sans-serif';
  const cleanName = creatorName.trim() || 'Jae Yun Park';
  ctx.fillText(`Made with Google AI Studio · Script by ${cleanName}`, w / 2, h / 2 + 16);
}

export function renderFrameAtTime(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeline: MasterTimeline,
  scene: SceneConfig,
  timeSec: number,
  creatorName = 'Jae Yun Park',
  director?: ThreeFilmDirector | null
) {
  ctx.clearRect(0, 0, w, h);

  // Check if we are in the final credit slate
  if (
    timeline.totalDurationSec > timeline.contentDurationSec &&
    timeSec >= timeline.contentDurationSec
  ) {
    drawCreditSlate(ctx, w, h, creatorName);
    return;
  }

  // Find active beat
  const activeBeat =
    timeline.beats.find((b) => timeSec >= b.startSec && timeSec < b.endSec) ??
    timeline.beats[timeline.beats.length - 1];

  if (!activeBeat) return;

  const localT = Math.max(0, timeSec - activeBeat.startSec);

  // Render full 3D WebGL scene when available; fall back to 2D if WebGL is unavailable
  const rendered3D = director ? director.renderToCanvas(ctx, w, h, timeline, timeSec) : false;

  if (!rendered3D) {
    // Subtle camera motion transform per beat
    ctx.save();
    const motion = activeBeat.beat.visualCue.cameraMotion;
    if (motion === 'zoom_in') {
      const z = 1 + Math.min(0.06, localT * 0.008);
      ctx.translate(w / 2, h / 2);
      ctx.scale(z, z);
      ctx.translate(-w / 2, -h / 2);
    } else if (motion === 'slow_pan') {
      const pan = -12 + Math.min(24, localT * 3);
      ctx.translate(pan, 0);
    }

    drawBackdrop(ctx, w, h, scene, activeBeat.beat, localT);

    // Draw friendly zombies in Beat 3 & distant in Beat 4 when relevant
    const propType = activeBeat.beat.visualCue.propType;
    if (propType === 'friendly_zombies') {
      drawFriendlyZombie(ctx, w * 0.72, h * 0.59, 0.85, localT, true);
      drawFriendlyZombie(ctx, w * 0.82, h * 0.62, 0.92, localT + 0.5, true);
      drawFriendlyZombie(ctx, w * 0.9, h * 0.6, 0.8, localT + 1.1, true);
    } else if (propType === 'building_house') {
      drawFriendlyZombie(ctx, w * 0.86, h * 0.63, 0.65, localT, true);
      drawFriendlyZombie(ctx, w * 0.93, h * 0.64, 0.6, localT + 0.4, true);
    }

    // Determine who is speaking right now
    const activeLine = activeBeat.lines.find(
      (l) => timeSec >= l.startSec && timeSec <= l.endSec
    );
    const aSpeaking = activeLine?.speaker === 'A';
    const bSpeaking = activeLine?.speaker === 'B';

    const charAX = propType === 'friendly_zombies' ? w * 0.28 : w * 0.34;
    const charBX = propType === 'friendly_zombies' ? w * 0.48 : w * 0.66;
    const charY = h * 0.61;
    const charScale = scene.style === '3d_animation' ? 1.15 : 1.08;

    drawCharacter(
      ctx,
      scene.charA,
      charAX,
      charY,
      charScale,
      1,
      activeBeat.beat.visualCue.charAMood,
      aSpeaking,
      scene.style,
      timeSec,
      {
        holdEmptyBasket: propType === 'empty_pantry',
      }
    );

    drawCharacter(
      ctx,
      scene.charB,
      charBX,
      charY,
      charScale,
      propType === 'friendly_zombies' ? 1 : -1,
      activeBeat.beat.visualCue.charBMood,
      bSpeaking,
      scene.style,
      timeSec,
      {
        showCuteBandage: propType === 'empty_pantry' || propType === 'friendly_zombies',
      }
    );

    ctx.restore();
  }

  // Live-action cinema letterbox & subtle warm film grade
  if (scene.style === 'live_action') {
    ctx.fillStyle = 'rgba(255, 238, 210, 0.06)';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#141716';
    ctx.fillRect(0, 0, w, 24);
    ctx.fillRect(0, h - 24, w, 24);
  }

  // Find active word-for-word subtitle caption
  const activeCaption =
    timeline.captions.find((c) => timeSec >= c.startSec && timeSec <= c.endSec) ?? null;

  drawBurnedInSubtitles(ctx, w, h, activeCaption, timeSec);
}

/**
 * Records the complete 30-second animated timeline + Gemini TTS English audio
 * into a downloadable .webm video Blob with burned-in subtitles and end credit.
 */
export async function recordMasterVideoBlob(
  timeline: MasterTimeline,
  scene: SceneConfig,
  creatorName: string,
  onProgress: (pct: number) => void
): Promise<Blob> {
  const width = 1280;
  const height = 720;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is not available.');

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const dest = audioCtx.createMediaStreamDestination();

  // Schedule all spoken lines onto the MediaStreamDestination
  const startAudioTime = audioCtx.currentTime + 0.1;
  for (const line of timeline.lines) {
    const src = audioCtx.createBufferSource();
    src.buffer = line.audioBuffer;
    if (line.playbackRate && line.playbackRate !== 1) {
      src.playbackRate.value = line.playbackRate;
    }
    src.connect(dest);
    src.start(startAudioTime + line.startSec);
  }

  const canvasStream = canvas.captureStream(30);
  const combinedStream = new MediaStream([
    ...canvasStream.getVideoTracks(),
    ...dest.stream.getAudioTracks(),
  ]);

  const mimeCandidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const selectedMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: selectedMime,
    videoBitsPerSecond: 3_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const director = new ThreeFilmDirector(scene, width, height);

  return new Promise<Blob>((resolve, reject) => {
    let rafId = 0;
    const renderStartPerf = performance.now();

    recorder.onerror = () => {
      cancelAnimationFrame(rafId);
      director.dispose();
      audioCtx.close().catch(() => {});
      reject(new Error('Video recording failed in this browser.'));
    };

    recorder.onstop = () => {
      cancelAnimationFrame(rafId);
      director.dispose();
      audioCtx.close().catch(() => {});
      onProgress(100);
      resolve(new Blob(chunks, { type: selectedMime }));
    };

    recorder.start(250);

    const step = () => {
      const elapsedSec = (performance.now() - renderStartPerf) / 1000;
      const pct = Math.min(99, Math.round((elapsedSec / timeline.totalDurationSec) * 100));
      onProgress(pct);

      renderFrameAtTime(ctx, width, height, timeline, scene, elapsedSec, creatorName, director);

      if (elapsedSec < timeline.totalDurationSec) {
        rafId = requestAnimationFrame(step);
      } else {
        recorder.stop();
      }
    };

    rafId = requestAnimationFrame(step);
  });
}
