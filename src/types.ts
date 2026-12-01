export type VisualStyle = '3d_animation' | 'realistic' | 'live_action';

export type ScreenStep = 1 | 2 | 3 | 4 | 5;

export type VoiceName = 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Zephyr';

export type PropSceneType =
  | 'countryside_start'
  | 'empty_pantry'
  | 'friendly_zombies'
  | 'building_house'
  | 'cozy_porch'
  | 'cafe_table'
  | 'rooftop_sunset';

export type CharacterMood =
  | 'worried'
  | 'calm'
  | 'warm'
  | 'surprised'
  | 'hopeful'
  | 'determined'
  | 'happy';

export interface ExpressionItem {
  id: string;
  english: string;
  korean: string;
  movie: string;
}

export interface CharacterSpec {
  id: 'A' | 'B';
  name: string;
  outfitName: string;
  outfitColor: string;
  accentColor: string;
  hairColor: string;
  skinTone: string;
  hairStyle: 'short' | 'bob' | 'wavy' | 'tied';
  voice: VoiceName;
}

export interface SceneConfig {
  place: string;
  situation: string;
  style: VisualStyle;
  charA: CharacterSpec;
  charB: CharacterSpec;
}

export interface DialogueLine {
  id: string;
  speaker: 'A' | 'B';
  text: string;
}

export interface BeatVisualCue {
  propType: PropSceneType;
  charAMood: CharacterMood;
  charBMood: CharacterMood;
  cameraMotion: 'slow_pan' | 'zoom_in' | 'two_shot' | 'wide_pull';
}

export interface StoryboardBeat {
  id: string;
  beatNumber: 1 | 2 | 3 | 4;
  label: 'Hook' | 'Problem' | 'Turn' | 'Close';
  timeRange: '0-7s' | '7-15s' | '15-23s' | '23-30s';
  startSec: number;
  endSec: number;
  sceneDescription: string;
  lines: DialogueLine[];
  subtitles: string[];
  visualCue: BeatVisualCue;
}

export interface SynthesizedLineAudio {
  lineId: string;
  speaker: 'A' | 'B';
  text: string;
  audioBase64: string;
  durationSec: number;
}

export interface BeatMediaClip {
  beatId: string;
  beatNumber: 1 | 2 | 3 | 4;
  status: 'idle' | 'generating' | 'ready' | 'error';
  errorMessage?: string;
  lineAudios: SynthesizedLineAudio[];
  totalDurationSec: number;
}
