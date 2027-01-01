import {
  actionFor,
  formatBinding,
  keyMap,
  type ActionKeys,
  type KeyMap,
  type SharedAction,
} from '@gfargo/tsoundkit/keymap'
import type { KeyName, KeyPress } from '@gfargo/tsoundkit/keys'
import { NOTE_EDIT_KEY } from '@gfargo/tsoundkit/note-edit'

/**
The keys tSynth shares with tPiano, tDrums, tBand and tBass, from
tSoundKit's key map. What tSynth does differently, on purpose:

- Letters play notes, laid out as in tPiano: A to ' along the middle row
  for the white keys, W E T Y U O P above for the black ones.
- Space plays and stops the loop, as in tPiano, tDrums, tBand and tBass.
  tPiano's sustain pedal is on N; tSynth has no pedal key (a MIDI
  keyboard's own pedal works), and the arpeggiator's hold (R) keeps notes
  going instead.
- Z X and [ ] move the keys an octave, as in tPiano; tBand and tBass use
  [ ] too.
- Tab moves through the panel's sections, as focus moves between panes in
  most terminal apps.
- 9 writes the loop as WAV and MIDI, as in tDrums and tBass.
- `/` opens the help as well as `?`, as in tPiano, tDrums and tBass.
- M turns all the sound off and on, as in tPiano.
- ` does nothing: tSynth plays its own patches, not sample sets.
*/
export const KEYS = keyMap({
  record: { label: 'record, close the loop, overdub' },
  playStop: { label: 'play / stop the loop' },
  takeBackNote: { label: 'take back the last note, or a clear' },
  takeBackLayer: { label: 'take back the last layer' },
  bringBack: { label: 'bring back what was taken back, or a patch' },
  clear: { label: 'clear the loop (press twice)' },
  tempoDown: { label: 'tempo down (Shift: 5)' },
  tempoUp: { label: 'tempo up (Shift: 5)' },
  tapTempo: { label: 'tap the tempo' },
  click: { label: 'click on / off' },
  quantize: { label: 'grid for new notes' },
  snapLoop: { label: 'snap the loop to the grid' },
  exportMidi: { label: 'export the loop as WAV and MIDI' },
  sampleSets: undefined,
  help: {
    keys: [
      { char: '/', shift: true },
      { char: '/', shift: false },
    ],
    label: 'this help',
  },
  silence: { label: 'silence, hide problems, or close help' },
  suspend: { label: 'suspend (fg comes back)' },
  quit: { label: 'quit (keeps patches and loop)' },
})

/**
The note keys and their semitones above the bottom C, as in tPiano.
*/
export const KEY_OFFSETS: Readonly<Record<string, number>> = {
  a: 0,
  w: 1,
  s: 2,
  e: 3,
  d: 4,
  f: 5,
  t: 6,
  g: 7,
  y: 8,
  h: 9,
  u: 10,
  j: 11,
  k: 12,
  o: 13,
  l: 14,
  p: 15,
  ';': 16,
  "'": 17,
}

export const NOTE_KEYS = Object.keys(KEY_OFFSETS).join('')

/**
The MIDI note a key plays with the keys starting from C of `octave`.
*/
export const midiForKey = (
  char: string,
  octave: number
): number | undefined => {
  const offset = KEY_OFFSETS[char]
  return offset === undefined ? undefined : (octave + 1) * 12 + offset
}

/**
The octave keys and which way each moves: Z and [ down, X and ] up.
*/
export const OCTAVE_KEYS: Readonly<Record<string, -1 | 1>> = {
  z: -1,
  x: 1,
  '[': -1,
  ']': 1,
}

/**
The key, with Ctrl, that edits notes on the piano roll, as in every app that
has one. 7 does as well.
*/
export const EDIT_KEY = 'e'

/**
The other keys only tSynth has.
*/
export const APP_CHARS = {
  chord: 'c',
  arp: 'q',
  hold: 'r',
  patch: 'v',
  mute: 'm',
  previousLoop: ',',
  nextLoop: '.',
  capture: '6',
  editNotes: NOTE_EDIT_KEY,
} as const

const chars = (text: string, shift?: boolean) =>
  [...text].map((char) => ({ char, shift }))

/**
The keys only tSynth has, for checking that none lands on a shared one.
*/
export const APP_KEYS: Record<string, ActionKeys> = {
  notes: { keys: chars(NOTE_KEYS), label: 'play a note (Shift: louder)' },
  octave: {
    keys: [...chars('zx'), ...chars('[]', false)],
    label: 'octave down / up',
  },
  chord: { keys: chars('c'), label: 'chord shape (Shift: back)' },
  arp: { keys: chars('q'), label: 'arpeggiator on / off' },
  hold: { keys: chars('r'), label: 'arpeggiator hold' },
  patch: { keys: chars('v'), label: 'next patch (Shift: back)' },
  mute: { keys: chars('m'), label: 'mute on / off' },
  editNotes: {
    keys: [{ char: EDIT_KEY, ctrl: true }, ...chars(NOTE_EDIT_KEY, false)],
    label: "edit the loop's notes",
  },
  double: {
    keys: chars(NOTE_EDIT_KEY, true),
    label: 'make the loop twice as long',
  },
  loops: { keys: chars(',.'), label: 'other loops (Shift+. copies)' },
  capture: { keys: chars('6'), label: 'keep what you just played' },
  slots: { keys: chars('1234'), label: 'play a kept patch (Shift: keep)' },
  panel: {
    keys: [
      { name: 'tab' },
      { name: 'up' },
      { name: 'down' },
      { name: 'left' },
      { name: 'right' },
    ],
    label: 'pick and change a setting',
  },
}

/**
The shared actions tSynth has: all but picking a sample set.
*/
export type SynthAction = Exclude<SharedAction, 'sampleSets'>

/**
The shared action a key press stands for, if any.
*/
export const sharedAction = (
  press: KeyPress<KeyName | 'delete'>
): SynthAction | undefined => actionFor(KEYS, press) as SynthAction | undefined

/**
How the help writes a shared action's keys: `-`, `Enter`.
*/
export const keysFor = (action: keyof KeyMap): string =>
  (KEYS[action]?.keys ?? []).map((binding) => formatBinding(binding)).join(', ')

export const labelFor = (action: keyof KeyMap): string =>
  KEYS[action]?.label ?? ''
