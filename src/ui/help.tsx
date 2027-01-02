import { type KeyMap, actionKeyLabel } from '@gfargo/tsoundkit/keymap'
import { NOTE_EDIT_HELP, NOTE_EDIT_KEY } from '@gfargo/tsoundkit/note-edit'
import { KEYS, keysFor, labelFor } from '../keys.js'
import { COLORS } from './theme.js'

const shared = (action: keyof KeyMap): readonly [string, string] => [
  keysFor(action),
  labelFor(action),
]

/**
Every key, grouped, with the shared keys where the keys setting has put
them, so call it after the settings are read. The keys tSynth shares with tPiano, tDrums, tBass and
tBand come from the shared key map (keys.ts). The `--help` text lists them
too.
*/
export const helpSections = (): ReadonlyArray<
  readonly [string, ReadonlyArray<readonly [string, string]>]
> => [
  [
    'Play',
    [
      ["A–'  W–P", 'play (Shift: louder)'],
      ['Z X  [ ]', 'octave down / up'],
      ['C  Shift+C', 'next chord shape / back'],
      ['Q', 'arpeggiator on / off'],
      ['R', 'arpeggiator hold'],
      ['V  Shift+V', 'next patch / back'],
      ['1–4', 'play a kept patch'],
      ['Shift+1–4', 'keep the patch there (twice)'],
    ],
  ],
  [
    'Sound',
    [
      ['Tab  Shift+Tab', 'next section / back'],
      ['↑ ↓', 'pick a setting'],
      ['← →', 'change it (Shift: further)'],
    ],
  ],
  [
    'Loop',
    [
      shared('record'),
      shared('playStop'),
      shared('takeBackNote'),
      shared('takeBackLayer'),
      shared('bringBack'),
      shared('clear'),
      [`${keysFor('tempoDown')} ${keysFor('tempoUp')}`, 'tempo (Shift: ±5)'],
      shared('tapTempo'),
      shared('click'),
      shared('quantize'),
      shared('snapLoop'),
      [', .  >', 'other loops / copy beside this one'],
      ['6', 'keep what you just played'],
      ['&', 'make the loop twice as long'],
    ],
  ],
  [
    'Edit notes',
    NOTE_EDIT_HELP.map(([key, text]) => [
      key === NOTE_EDIT_KEY ? 'Ctrl+E' : key,
      text,
    ]),
  ],
  [
    'App',
    [
      ['M', 'mute on / off'],
      shared('exportMidi'),
      shared('silence'),
      shared('help'),
      shared('suspend'),
      shared('quit'),
    ],
  ],
]

/**
The notes under the keys, naming the shared keys as they are now, and the
MIDI keyboards playing (`midi`), if any. Exported for tests.
*/
export const helpNotesText = (midi: readonly string[] = []): string[] => {
  const record = actionKeyLabel(KEYS, 'record', { first: true })
  const bringBack = actionKeyLabel(KEYS, 'bringBack', { first: true })
  return [
    `${record} records from your first note. ${record} again closes the loop and keeps recording over it, a layer each pass; ${record} once more just plays.`,
    'With the arpeggiator on, held keys play one note at a time in time with the loop; with hold on, they keep going after you let go. Held while recording over the loop, they go in once, for one pass, then the loop plays them.',
    `V and 1-4 switch patch at once; a patch changed since it was picked shows "*", and ${bringBack} brings it back after a switch.`,
    ...(midi.length > 0
      ? [
          `MIDI: ${midi.join(', ')} plays every note it has. Its pedal holds notes, its wheels bend and add vibrato, its knobs turn the filter, envelope, LFO and volume, its first fader is how loud tSynth is, and its transport buttons work the loop.`,
        ]
      : []),
    'Your patches, your kept slots and the loop are saved as you go.',
  ]
}

/**
The help's own parts for tSoundKit's `useHelp`: the key colour.
*/
export const HELP = { keyColor: COLORS.brand } as const
