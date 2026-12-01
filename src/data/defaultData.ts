import { CharacterSpec, ExpressionItem, SceneConfig, StoryboardBeat, VisualStyle } from '../types';

export const DEFAULT_EXPRESSIONS: ExpressionItem[] = [
  {
    id: 'exp-1',
    english: 'I feel so suffocated living out here.',
    korean: '여기서 살아가는게 너무 답답하게 느껴져요',
    movie: 'MINARI',
  },
  {
    id: 'exp-2',
    english: 'Think about the long run.',
    korean: '장기적으로 생각해봐',
    movie: 'MINARI',
  },
  {
    id: 'exp-3',
    english: 'Even when life feels hard, we have our family bond.',
    korean: '삶이 힘들게 느껴질 때에도 우리는 가족과의 유대가 있어',
    movie: 'MINARI',
  },
  {
    id: 'exp-4',
    english: 'To make things worse, I got bitten by a zombie.',
    korean: '상황을 더 악화 시켜지게도, 나는 좀비에게 물렸어',
    movie: 'Noting Hill',
  },
  {
    id: 'exp-5',
    english: "Fair enough. Let's meet halfway.",
    korean: '일리있네 너의 방식대로 해보자',
    movie: 'MINARI',
  },
];

export const DEFAULT_USER_SCRIPT = `A: I feel so suffocated living out here.
B: Think about the long run.
B: Even when life feels hard, we have our family bond.
A: We are running out of food.
B: To make things worse, I got bitten by a zombie.
A: Look! Wait... it appears they are scared of you!
A: How about building a house right in the middle of all these zombies? You've got your special power!
B: Fair enough. Let's meet halfway.`;

export const OUTFIT_PRESETS: Array<{
  name: string;
  outfitColor: string;
  accentColor: string;
}> = [
  { name: 'Sage Cardigan', outfitColor: '#4A7C6F', accentColor: '#E5EFEA' },
  { name: 'Warm Terracotta Coat', outfitColor: '#C46D4E', accentColor: '#FBECE6' },
  { name: 'Slate Denim Jacket', outfitColor: '#49637A', accentColor: '#E8EFF5' },
  { name: 'Honey Ochre Sweater', outfitColor: '#C7923E', accentColor: '#FDF4E3' },
  { name: 'Dusty Plum Knit', outfitColor: '#7D5C72', accentColor: '#F5EDF2' },
];

export const DEFAULT_CHAR_A: CharacterSpec = {
  id: 'A',
  name: 'Hana',
  outfitName: 'Warm Terracotta Coat',
  outfitColor: '#C46D4E',
  accentColor: '#FBECE6',
  hairColor: '#2B2523',
  skinTone: '#F3CFAF',
  hairStyle: 'bob',
  voice: 'Kore',
};

export const DEFAULT_CHAR_B: CharacterSpec = {
  id: 'B',
  name: 'Minho',
  outfitName: 'Sage Cardigan',
  outfitColor: '#4A7C6F',
  accentColor: '#E5EFEA',
  hairColor: '#26292B',
  skinTone: '#ECC39E',
  hairStyle: 'short',
  voice: 'Puck',
};

export const DEFAULT_SCENE: SceneConfig = {
  place: 'Quiet countryside farmhouse surrounded by green hills',
  situation:
    'Two family members feel stuck living far from the city until comical zombies appear and turn out to be scared of one of them.',
  style: 'realistic',
  charA: DEFAULT_CHAR_A,
  charB: DEFAULT_CHAR_B,
};

export const PLACE_SUGGESTIONS = [
  'Quiet countryside farmhouse surrounded by green hills',
  'Warm campus cafe on a rainy afternoon',
  'Sunlit university rooftop overlooking the city',
  'Cozy neighborhood park with wooden benches',
];

export const SITUATION_SUGGESTIONS = [
  'Two family members feel stuck living far from the city until comical zombies appear and turn out to be scared of one of them.',
  'Two college friends disagree about exam prep until an unexpected twist brings them together.',
  'Roommates struggle with a tiny apartment until they discover a hidden upside.',
];

export const STYLE_OPTIONS: Array<{
  id: VisualStyle;
  title: string;
  koreanLabel: string;
  description: string;
  imageUrl: string;
}> = [
  {
    id: '3d_animation',
    title: '3D Animation',
    koreanLabel: '3D 애니메이션',
    description: 'Soft sculpted lighting, gentle rounded silhouettes, and expressive motion.',
    imageUrl: '/src/assets/images/style_3d_animation_1795581581281.jpg',
  },
  {
    id: 'realistic',
    title: 'Realistic',
    koreanLabel: '사실적 일러스트',
    description: 'Painterly natural golden-hour light, detailed architecture, and calm depth.',
    imageUrl: '/src/assets/images/style_realistic_1795581581995.jpg',
  },
  {
    id: 'live_action',
    title: 'Live-Action Style',
    koreanLabel: '실사 영화 스타일',
    description: 'Warm 35mm cinema framing, shallow focus, and natural camera cuts.',
    imageUrl: '/src/assets/images/style_live_action_1795581582539.jpg',
  },
];

export const DEFAULT_STORYBOARD_FROM_USER_SCRIPT: StoryboardBeat[] = [
  {
    id: 'beat-1',
    beatNumber: 1,
    label: 'Hook',
    timeRange: '0-7s',
    startSec: 0,
    endSec: 7,
    sceneDescription:
      'Outside the quiet countryside farmhouse, Hana sighs at the empty hills while Minho looks toward the horizon calmly.',
    lines: [
      { id: 'l-1', speaker: 'A', text: 'I feel so suffocated living out here.' },
      { id: 'l-2', speaker: 'B', text: 'Think about the long run.' },
    ],
    subtitles: [
      'I feel so suffocated living out here.',
      'Think about the long run.',
    ],
    visualCue: {
      propType: 'countryside_start',
      charAMood: 'worried',
      charBMood: 'calm',
      cameraMotion: 'slow_pan',
    },
  },
  {
    id: 'beat-2',
    beatNumber: 2,
    label: 'Problem',
    timeRange: '7-15s',
    startSec: 7,
    endSec: 15,
    sceneDescription:
      'Minho offers reassurance, Hana holds an empty food basket, and Minho reveals a funny bandage from a zombie bite.',
    lines: [
      {
        id: 'l-3',
        speaker: 'B',
        text: 'Even when life feels hard, we have our family bond.',
      },
      { id: 'l-4', speaker: 'A', text: 'We are running out of food.' },
      {
        id: 'l-5',
        speaker: 'B',
        text: 'To make things worse, I got bitten by a zombie.',
      },
    ],
    subtitles: [
      'Even when life feels hard, we have our family bond.',
      'We are running out of food.',
      'To make things worse, I got bitten by a zombie.',
    ],
    visualCue: {
      propType: 'empty_pantry',
      charAMood: 'worried',
      charBMood: 'warm',
      cameraMotion: 'two_shot',
    },
  },
  {
    id: 'beat-3',
    beatNumber: 3,
    label: 'Turn',
    timeRange: '15-23s',
    startSec: 15,
    endSec: 23,
    sceneDescription:
      'Goofy green zombies peek over the wooden fence, see Minho, gasp in surprise, and back away nervously.',
    lines: [
      {
        id: 'l-6',
        speaker: 'A',
        text: 'Look! Wait... it appears they are scared of you!',
      },
    ],
    subtitles: ['Look! Wait... it appears they are scared of you!'],
    visualCue: {
      propType: 'friendly_zombies',
      charAMood: 'surprised',
      charBMood: 'surprised',
      cameraMotion: 'zoom_in',
    },
  },
  {
    id: 'beat-4',
    beatNumber: 4,
    label: 'Close',
    timeRange: '23-30s',
    startSec: 23,
    endSec: 30,
    sceneDescription:
      'Hana grins with a bright idea for a safe new house right in the center while Minho nods and agrees.',
    lines: [
      {
        id: 'l-7',
        speaker: 'A',
        text: "How about building a house right in the middle of all these zombies? You've got your special power!",
      },
      { id: 'l-8', speaker: 'B', text: "Fair enough. Let's meet halfway." },
    ],
    subtitles: [
      "How about building a house right in the middle of all these zombies? You've got your special power!",
      "Fair enough. Let's meet halfway.",
    ],
    visualCue: {
      propType: 'building_house',
      charAMood: 'happy',
      charBMood: 'determined',
      cameraMotion: 'wide_pull',
    },
  },
];
