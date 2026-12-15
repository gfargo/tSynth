import { useInput } from 'ink'
import React, { useState } from 'react'
import type { InputMode } from '@gfargo/tsoundkit/key-tracker'
import type { KeyMap } from '@gfargo/tsoundkit/keymap'
import {
  HelpScreen,
  helpPageStep,
  type HelpPageKeys,
  KEY_RELEASE_TEXT,
  layoutHelp,
  type HelpLayout,
} from '@gfargo/tsoundkit/ink'
import { keysFor, labelFor } from '../keys.js'
import { COLORS } from './theme.js'

const shared = (action: keyof KeyMap): readonly [string, string] => [
  keysFor(action),
  labelFor(action),
]

/**
Every key, grouped. The keys tSynth shares with tPiano, tDrums, tBass and
tBand come from the shared key map (keys.ts). The `--help` text lists them
too.
*/
export const HELP_SECTIONS: ReadonlyArray<
  readonly [string, ReadonlyArray<readonly [string, string]>]
> = [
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
}

/**
The notes under the keys. Exported for tests.
*/
export const HELP_NOTES = [
  'Enter records from your first note. Enter again closes the loop and keeps recording over it, a layer each pass; Enter once more just plays.',
  'With the arpeggiator on, held keys play one note at a time in time with the loop; with hold on, they keep going after you let go.',
  'Your patches, your kept slots and the loop are saved as you go.',
]

const helpNotes = (syncText: string | undefined): string[] =>
  syncText === undefined
    ? HELP_NOTES
    : [...HELP_NOTES, `${syncText}; tempo changes reach every app`]

/**
How the help is laid out in this much room: its columns and pages.
*/
export const helpLayout = ({
  width,
  height,
  mode,
  syncText,
}: HelpProps): HelpLayout =>
  layoutHelp(HELP_SECTIONS, {
    width,
    height,
    notes: [...helpNotes(syncText), KEY_RELEASE_TEXT[mode]],
  })

/**
The keys that turn the help's pages, as its page line names them.
*/
export const HELP_PAGE_KEYS: HelpPageKeys = ['PgUp', 'PgDn']

/**
Every key, in as many columns as fit, on as many pages as the height needs.
Page Up and Page Down turn the pages.
*/
export default function Help(props: HelpProps) {
  const { width, height, mode, syncText } = props
  const pages = helpLayout(props).pages.length
  const [page, setPage] = useState(0)
  useInput(
    (_input, key) => {
      const step = key.pageUp || key.pageDown ? helpPageStep(key) : 0
      if (step !== 0) {
        setPage((previous) =>
          Math.max(0, Math.min(pages - 1, Math.min(previous, pages - 1) + step))
        )
      }
    },
    { isActive: pages > 1 }
  )

  return (
    <HelpScreen
      sections={HELP_SECTIONS}
      width={width}
      height={height}
      keyColor={COLORS.brand}
      keyRelease={mode}
      notes={helpNotes(syncText)}
      page={page}
      pageKeys={HELP_PAGE_KEYS}
    />
  )
}
