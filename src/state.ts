import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_ARP,
  parseArpSettings,
  type ArpSettings,
} from '@gfargo/tsoundkit/arp'
import { CHORD_SHAPES } from '@gfargo/tsoundkit/chords'
import { PATCHES, parsePatch, type Patch } from '@gfargo/tsoundkit/patches'
import { configDirectory } from '@gfargo/tsoundkit/settings'

/**
How many patches you can keep on the number keys.
*/
export const SLOT_COUNT = 4

/**
The lowest and highest octave the keys can start from: the bottom key plays
C of that octave.
*/
export const MIN_OCTAVE = 1
export const MAX_OCTAVE = 7
export const DEFAULT_OCTAVE = 4

/**
Where the patch came from, for showing when it has been changed since.
*/
export type PatchSource =
  { kind: 'factory'; index: number } | { kind: 'slot'; index: number }

/**
Everything tSynth keeps between sessions besides the loop.
*/
export type SynthState = {
  /**
  The sound being played, as it was left.
  */
  patch: Patch
  source: PatchSource | undefined
  /**
  Your patches on 1 to 4. Empty slots are undefined.
  */
  slots: Array<Patch | undefined>
  arp: ArpSettings
  arpOn: boolean
  /**
  The chord one key plays, by its shape's name, or undefined for one note.
  */
  chord: string | undefined
  octave: number
}

export const defaultState = (): SynthState => ({
  patch: { ...PATCHES[1]! },
  source: { kind: 'factory', index: 1 },
  slots: Array.from({ length: SLOT_COUNT }, () => undefined),
  arp: { ...DEFAULT_ARP },
  arpOn: false,
  chord: undefined,
  octave: DEFAULT_OCTAVE,
})

export const defaultStatePath = (): string =>
  path.join(configDirectory('tsynth'), 'patches.json')

const STATE_VERSION = 1

export const serializeState = (state: SynthState): string =>
  `${JSON.stringify(
    {
      version: STATE_VERSION,
      patch: state.patch,
      source: state.source,
      slots: state.slots.map((slot) => slot ?? null),
      arp: state.arp,
      arpOn: state.arpOn,
      chord: state.chord ?? null,
      octave: state.octave,
    },
    undefined,
    2
  )}\n`

const parseSource = (value: unknown): PatchSource | undefined => {
  if (typeof value !== 'object' || value === null) {
    return undefined
  }

  const { kind, index } = value as Record<string, unknown>
  if (typeof index !== 'number' || !Number.isSafeInteger(index) || index < 0) {
    return undefined
  }

  if (kind === 'factory' && index < PATCHES.length) {
    return { kind, index }
  }

  return kind === 'slot' && index < SLOT_COUNT ? { kind, index } : undefined
}

/**
The state from a saved file. Anything missing or wrong falls back to its
default; a file that isn't JSON at all, or isn't tSynth's, throws.
*/
export const parseState = (text: string): SynthState => {
  const data = JSON.parse(text) as unknown
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new Error('it is not a tSynth patch file')
  }

  const record = data as Record<string, unknown>
  if (record['version'] !== STATE_VERSION) {
    throw new Error(
      `it has version ${String(record['version'])}, not ${STATE_VERSION}`
    )
  }

  const state = defaultState()
  if (record['patch'] !== undefined) {
    state.patch = parsePatch(record['patch']).patch
  }

  state.source = parseSource(record['source'])
  const slots = Array.isArray(record['slots']) ? record['slots'] : []
  state.slots = state.slots.map((_empty, index) => {
    const slot = slots[index] as unknown
    return slot === null || slot === undefined
      ? undefined
      : parsePatch(slot).patch
  })
  state.arp = parseArpSettings(record['arp'])
  state.arpOn = record['arpOn'] === true
  const { chord, octave } = record
  state.chord = CHORD_SHAPES.some((shape) => shape.name === chord)
    ? (chord as string)
    : undefined
  if (typeof octave === 'number' && Number.isSafeInteger(octave)) {
    state.octave = Math.min(MAX_OCTAVE, Math.max(MIN_OCTAVE, octave))
  }

  return state
}

export type LoadedState = {
  state: SynthState
  /**
  No file yet: nothing to compare saves against.
  */
  isNew: boolean
  /**
  The file couldn't be read or copied aside, so it mustn't be saved over.
  */
  keepFile?: boolean
  problem?: string
}

/**
Read the saved patches. A file that can't be read starts fresh; one that
isn't a patch file is copied aside first, so saving never loses it.
*/
export const loadState = (file: string): LoadedState => {
  let text: string
  try {
    text = fs.readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { state: defaultState(), isNew: true }
    }

    return {
      state: defaultState(),
      isNew: true,
      keepFile: true,
      problem: `Couldn't read ${file}: ${(error as Error).message}`,
    }
  }

  try {
    return {
      state: parseState(text.replace(/^\u{FEFF}/v, '')),
      isNew: false,
    }
  } catch (error) {
    const reason = (error as Error).message
    const backup = `${file}.bak`
    try {
      fs.copyFileSync(file, backup)
    } catch (copyError) {
      return {
        state: defaultState(),
        isNew: true,
        keepFile: true,
        problem: `Couldn't read the patches in ${file} (${reason}) or copy it aside (${(copyError as Error).message}), so tSynth started fresh and won't save over it.`,
      }
    }

    return {
      state: defaultState(),
      isNew: true,
      problem: `Couldn't read the patches in ${file} (${reason}), so tSynth started fresh. The old file is kept as ${path.basename(backup)}.`,
    }
  }
}

/**
A factory patch by its number (1 up) or its name, any case.
*/
export const findPatch = (
  wanted: string
): { patch: Patch; index: number } | undefined => {
  const trimmed = wanted.trim()
  const number = Number(trimmed)
  const index =
    /^\d+$/v.test(trimmed) && number >= 1 && number <= PATCHES.length
      ? number - 1
      : PATCHES.findIndex(
          (patch) => patch.name.toLowerCase() === trimmed.toLowerCase()
        )
  return index === -1 ? undefined : { patch: { ...PATCHES[index]! }, index }
}
