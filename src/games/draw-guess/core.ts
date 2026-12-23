/* core.ts — Draw & Guess (turn archetype, friend-only). Pure.
   3 rounds; the round's picker draws one of 3 seeded word options
   while the other guesses in chat; a correct guess ends the round
   early. Turns: picker draws (strokes accumulate on their client and
   broadcast), guesser's correct guess flips the roles. Hidden info:
   the word is redacted in view() for the guesser — the picker's
   client validates guesses (same trust call as Codebreaker).

   Stroke payload: [{x,y}...] in 0..1 canvas space, capped at 400
   points per round; words from a curated drawable-noun list. */

import type { PlayerId, TurnGame, Config, PublicView } from '../core/types';
import { makeRng } from '../core/rng';

export interface Stroke {
  x: number;
  y: number;
}

export type DrawAction =
  | { kind: 'pick'; wordIdx: 0 | 1 | 2 }
  | { kind: 'stroke'; stroke: Stroke[] }
  | { kind: 'guess'; word: string };

export interface DrawState {
  _seed: number; // carried for round regeneration
  round: number; // 0..2
  pickerWord: string | null; // the chosen word (hidden from guesser)
  options: string[]; // 3 word options for the picker
  picked: boolean;
  strokes: Stroke[][]; // the drawing so far this round
  scores: [number, number]; // correct guesses
  deadlineAt: number; // tick budget proxy (unused in core)
  over: boolean;
  winner: PlayerId | 'draw' | null;
}

/* ~300 drawable nouns, grouped for variety; the seed picks 3. */
const WORDS = [
  'apple', 'arrow', 'balloon', 'banana', 'banner', 'basket', 'beacon',
  'bear', 'bee', 'bell', 'belt', 'bench', 'bicycle', 'bird', 'blanket',
  'boat', 'bone', 'book', 'boot', 'bottle', 'bowl', 'box', 'bracelet',
  'bread', 'bridge', 'broom', 'brush', 'bucket', 'bug', 'bulb',
  'butterfly', 'cabin', 'cactus', 'cake', 'camera', 'campfire', 'candle',
  'canoe', 'castle', 'cat', 'chain', 'chair', 'chalk', 'cheese', 'cherry',
  'clock', 'cloud', 'coat', 'comb', 'compass', 'computer', 'cookie',
  'corn', 'crab', 'crayon', 'crown', 'cup', 'curtain', 'diamond',
  'dice', 'dog', 'door', 'dragon', 'drum', 'duck', 'ear', 'egg',
  'elephant', 'envelope', 'eye', 'fan', 'farm', 'feather', 'fence',
  'ferry', 'flag', 'flashlight', 'flower', 'flute', 'foot', 'fork',
  'fountain', 'fox', 'frog', 'glasses', 'glove', 'grapes', 'guitar',
  'hammer', 'hat', 'helmet', 'hen', 'hill', 'hive', 'hook', 'horn',
  'horse', 'hourglass', 'house', 'ice cream', 'igloo', 'island',
  'jacket', 'jar', 'jeans', 'jet', 'jewel', 'jigsaw', 'kangaroo',
  'kettle', 'key', 'kite', 'knee', 'knight', 'knife', 'ladder',
  'lantern', 'leaf', 'leash', 'legend', 'lemon', 'letter', 'lightning',
  'lion', 'lizard', 'lock', 'log', 'lollipop', 'moon', 'map', 'mask',
  'match', 'microphone', 'microwave', 'mirror', 'mitten', 'monkey',
  'moon', 'mug', 'mushroom', 'nail', 'necklace', 'needle', 'nest',
  'net', 'nut', 'ocean', 'octopus', 'office', 'olive', 'onion',
  'orange', 'ostrich', 'oven', 'owl', 'paddle', 'paintbrush', 'pan',
  'pants', 'parachute', 'parrot', 'peach', 'pear', 'pepper', 'piano',
  'pie', 'pig', 'pillow', 'pineapple', 'pipe', 'pizza', 'plane',
  'plate', 'pliers', 'pocket', 'polar bear', 'pool', 'postcard',
  'potato', 'pouch', 'present', 'pretzel', 'pump', 'pumpkin', 'pyramid',
  'quilt', 'rabbit', 'radio', 'rainbow', 'rake', 'ribbon', 'ring',
  'rocket', 'roof', 'rope', 'rose', 'sack', 'sailboat', 'sandwich',
  'satellite', 'saw', 'scales', 'scarf', 'school', 'scissors', 'screen',
  'screw', 'seal', 'seat', 'shark', 'sharpener', 'shelf', 'shell',
  'shirt', 'shoe', 'shorts', 'shovel', 'sign', 'sink', 'skate',
  'ski', 'skull', 'sled', 'snail', 'snake', 'snowman', 'sock',
  'spade', 'spider', 'spoon', 'stairs', 'stamp', 'star', 'steam',
  'stem', 'stool', 'stop sign', 'stove', 'straw', 'suitcase', 'sun',
  'sweater', 'swing', 'sword', 'table', 'teapot', 'tent', 'tie',
  'tiger', 'toaster', 'toddler', 'toilet', 'tomato', 'tongs', 'tooth',
  'tortoise', 'towel', 'tower', 'traffic light', 'train', 'tree',
  'triangle', 'trombone', 'trumpet', 'tunnel', 'turtle', 'tv',
  'umbrella', 'unicorn', 'van', 'vase', 'violin', 'volcano', 'wagon',
  'wallet', 'walnut', 'walrus', 'watch', 'watering can', 'whale',
  'whisk', 'whistle', 'windmill', 'window', 'wing', 'wire', 'wolf',
  'wrench', 'zebra', 'zipper', 'zoo',
];

const ROUNDS = 3;
const MAX_STROKE_PTS = 400;

/* 3 distinct word options from the seed + round */
function optionsFor(seed: number, round: number): string[] {
  const rng = makeRng((seed + round * 1013) >>> 0);
  const opts: string[] = [];
  let guard = 0;
  while (opts.length < 3 && guard < 200) {
    guard++;
    const w = WORDS[rng.int(WORDS.length)]!;
    if (!opts.includes(w)) opts.push(w);
  }
  return opts;
}

export const draw: TurnGame<DrawState, DrawAction> = {
  meta: {
    id: 'draw-guess',
    title: 'Draw & Guess',
    blurb: 'Sketch it. They name it.',
    archetype: 'turn',
    tags: ['quick', 'turn'],
    icon: 'more',
    rules: [
      'Three rounds each way. Pick one of 3 words.',
      'Draw on the canvas — strokes appear live for them.',
      'They guess in chat. Right guess ends the round early.',
      'Most rounds won takes it.',
    ],
    supportsSolo: false, // needs a live pair — the picker validates
    supportsRandom: false, // friend-only v1 (§12.2 hidden-info call)
    skinId: 'draw-guess',
  },
  init(seed: number, _config: Config): DrawState {
    return {
      _seed: seed,
      round: 0,
      pickerWord: null,
      options: optionsFor(seed, 0),
      picked: false,
      strokes: [],
      scores: [0, 0],
      deadlineAt: 0,
      over: false,
      winner: null,
    };
  },
  legal(state: DrawState, by: PlayerId): DrawAction[] {
    if (state.over) return [];
    const picker: PlayerId = state.round % 2 === 0 ? 'p1' : 'p2';
    if (by === picker) {
      if (!state.picked) {
        return [0, 1, 2].map((i) => ({ kind: 'pick', wordIdx: i as 0 | 1 | 2 }));
      }
      return [{ kind: 'stroke', stroke: [] }]; // strokes stream freely
    }
    /* guesser: guess the word */
    return state.picked ? [{ kind: 'guess', word: '' }] : [];
  },
  apply(state: DrawState, action: DrawAction, by: PlayerId): DrawState {
    if (state.over) throw new Error('game over');
    const picker: PlayerId = state.round % 2 === 0 ? 'p1' : 'p2';
    if (by !== picker && action.kind !== 'guess') throw new Error('not the guesser');
    if (by === picker && action.kind === 'guess') throw new Error('picker cannot guess');

    if (action.kind === 'pick') {
      if (state.picked) throw new Error('already picked');
      const word = state.options[action.wordIdx];
      if (!word) throw new Error('bad option');
      return { ...state, picked: true, pickerWord: word };
    }

    if (action.kind === 'stroke') {
      if (!state.picked) throw new Error('pick a word first');
      if (by !== picker) throw new Error('only the picker draws');
      const pts = action.stroke.slice(0, MAX_STROKE_PTS);
      const strokes = [...state.strokes, pts];
      if (strokes.flat().length > MAX_STROKE_PTS * 3) {
        return { ...state, strokes: state.strokes }; // cap total
      }
      return { ...state, strokes };
    }

    /* guess */
    if (!state.picked) throw new Error('nothing to guess yet');
    const word = (action.word ?? '').trim().toLowerCase();
    if (!word) throw new Error('empty guess');
    if (word !== state.pickerWord?.toLowerCase()) {
      /* wrong guess: no state change (chat still shows it) */
      return state;
    }
    /* correct: score, next round */
    const scores: [number, number] =
      by === 'p1' ? [state.scores[0] + 1, state.scores[1]] : [state.scores[0], state.scores[1] + 1];
    const round = state.round + 1;
    if (round >= ROUNDS) {
      const winner: PlayerId | 'draw' =
        scores[0] === scores[1] ? 'draw' : scores[0] > scores[1] ? 'p1' : 'p2';
      return { ...state, scores, round, over: true, winner };
    }
    return {
      ...state,
      scores,
      round,
      picked: false,
      pickerWord: null,
      options: optionsFor(state._seed, round),
      strokes: [],
    };
  },
  turnOf(state: DrawState): PlayerId {
    /* while picked, both act in their roles — the engine sees the
       picker as the turn owner (strokes are free), the guesser's
       guesses flow through apply without a turn switch. */
    return state.round % 2 === 0 ? 'p1' : 'p2';
  },
  status(state: DrawState) {
    if (!state.over) return { over: false };
    return { over: true, winner: state.winner ?? 'draw', scores: state.scores };
  },
  view(state: DrawState, as: PlayerId): PublicView {
    const picker: PlayerId = state.round % 2 === 0 ? 'p1' : 'p2';
    const isPicker = as === picker;
    return {
      round: state.round,
      picked: state.picked,
      options: isPicker ? state.options : [],
      /* the word is hidden from the guesser */
      word: isPicker ? state.pickerWord : null,
      strokes: state.strokes,
      scores: state.scores,
      over: state.over,
    };
  },
};

export { ROUNDS, WORDS };
