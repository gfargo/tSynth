import React from 'react'
import type { InputMode } from '@gfargo/tsoundkit/key-tracker'
import { type KeyMap, actionKeyLabel } from '@gfargo/tsoundkit/keymap'
import {
  HelpScreen,
  KEY_RELEASE_TEXT,
  layoutHelp,
  type HelpLayout,
} from '@gfargo/tsoundkit/ink'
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
    ],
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

const KEY_COLUMN = 17

/**
One key's line in the `--help` text: the keys, then what they do in a
column of its own. Keys too long for that column get a line to themselves,
with what they do under the column.
*/
export const helpTextLine = (key: string, what: string): string =>
  key.length < KEY_COLUMN
    ? `    ${key.padEnd(KEY_COLUMN)}${what}`
    : `    ${key}\n    ${' '.repeat(KEY_COLUMN)}${what}`

export type HelpProps = {
  readonly width: number
  readonly height: number
  /**
  How key releases are being read.
  */
  readonly mode: InputMode
  /**
  How the link to the other apps stands, with `--sync`.
  */
  readonly syncText?: string
  /**
  The problems still standing, from the message board, so one dismissed or
  gone by can be read again.
  */
  readonly problems?: readonly string[]
  /**
  The page shown; the app turns them.
  */
  readonly page?: number
}

/**
The notes under the keys, naming the shared keys as they are now. Exported
for tests.
*/
export const helpNotesText = (): string[] => {
  const record = actionKeyLabel(KEYS, 'record', { first: true })
  const bringBack = actionKeyLabel(KEYS, 'bringBack', { first: true })
  return [
    `${record} records from your first note. ${record} again closes the loop and keeps recording over it, a layer each pass; ${record} once more just plays.`,
    'With the arpeggiator on, held keys play one note at a time in time with the loop; with hold on, they keep going after you let go. Held while recording over the loop, they go in once, for one pass, then the loop plays them.',
    `V and 1-4 switch patch at once; a patch changed since it was picked shows "*", and ${bringBack} brings it back after a switch.`,
    'Your patches, your kept slots and the loop are saved as you go.',
  ]
}

const helpNotes = ({
  syncText,
  problems = [],
}: Pick<HelpProps, 'syncText' | 'problems'>): string[] => [
  ...problems,
  ...helpNotesText(),
  ...(syncText === undefined
    ? []
    : [`${syncText}; tempo changes reach every app`]),
]

/**
How the help is laid out in this much room: its columns and pages.
*/
export const helpLayout = (props: HelpProps): HelpLayout =>
  layoutHelp(helpSections(), {
    width: props.width,
    height: props.height,
    notes: [...helpNotes(props), KEY_RELEASE_TEXT[props.mode]],
  })

/**
Every key, in as many columns as fit, on as many pages as the height needs.
The app turns the pages, with ↑ ↓ Page Up and Page Down.
*/
export default function Help(props: HelpProps) {
  const { width, height, mode, page = 0 } = props
  return (
    <HelpScreen
      sections={helpSections()}
      width={width}
      height={height}
      keyColor={COLORS.brand}
      keyRelease={mode}
      notes={helpNotes(props)}
      page={page}
      isActive={false}
    />
  )
}
