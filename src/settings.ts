import os from 'node:os'
import path from 'node:path'
import { splitCommand } from '@gfargo/tsoundkit/players'
import {
  latencyReason,
  loadSettings,
  mergeOptions,
  oneOfCheck,
  settingsPath,
  SHARED_SETTINGS,
  type SettingChecks,
  type SettingValues,
} from '@gfargo/tsoundkit/settings'
import { MAX_TEMPO, MIN_TEMPO } from '@gfargo/tsoundkit/looper'
import { THEME_SETTINGS } from '@gfargo/tsoundkit/theme'
import { DEFAULT_UNDO_STEPS, undoBudgetReason } from '@gfargo/tsoundkit/undo'
import { outputNameReason } from './output.js'

/**
What `settings.json` can hold: the settings every app shares, how many
notes Backspace can take back, where the export key saves, and the colour
theme: auto (from the terminal's background), dark or light.
*/
export const SETTINGS = {
  ...SHARED_SETTINGS,
  undo: 'number',
  tempo: 'number',
  exportFolder: 'string',
  theme: 'string',
} as const

export const defaultSettingsPath = (): string => settingsPath('tsynth')

export type StartOptions = {
  output: string | undefined
  stream: string | undefined
  latency: number | undefined
  undo: number
  tempo: number | undefined
}

export type Settings = SettingValues<typeof SETTINGS>

/**
Why a tempo can't be used, worded to follow its name, or undefined when it
is fine or not set.
*/
export const tempoReason = (value: number | undefined): string | undefined =>
  value === undefined ||
  (Number.isFinite(value) && value >= MIN_TEMPO && value <= MAX_TEMPO)
    ? undefined
    : `must be a number of beats per minute from ${MIN_TEMPO} to ${MAX_TEMPO}`

/**
Why `--tempo` can't be used, or undefined.
*/
export const tempoProblem = (value: number | undefined): string | undefined => {
  const reason = tempoReason(value)
  return reason === undefined ? undefined : `--tempo ${reason}`
}

/**
Why a command for playing raw audio can't be used, worded to follow its
name, or undefined. An empty one is let through, as `--stream ""` is.
*/
const commandReason = (value: string): string | undefined => {
  try {
    splitCommand(value)
    return undefined
  } catch (error) {
    return (error as Error).message
  }
}

/**
Why a value in the file can't be used, worded to follow its name. The same
reasons as the flags give, so the file and the flags agree.
*/
const checks: SettingChecks<typeof SETTINGS> = {
  output: (value) => outputNameReason(value),
  stream: commandReason,
  // The command for playing a file, which tSynth never does.
  player: () => undefined,
  latency: latencyReason,
  undo: undoBudgetReason,
  tempo: tempoReason,
  exportFolder: (value) => (value.trim() === '' ? 'is empty' : undefined),
  theme: oneOfCheck(THEME_SETTINGS),
}

/**
A folder named in the settings file, as a full path: `~` is the home
folder, and a relative path starts from the settings file's own folder, so
it means the same wherever tSynth is started.
*/
const settingFolder = (value: string, file: string): string => {
  const fromHome =
    value === '~' || value.startsWith('~/') || value.startsWith('~\\')
  return fromHome
    ? path.join(os.homedir(), value.slice(1))
    : path.resolve(path.dirname(file), value)
}

/**
The settings file, read with any problems as lines to show. A value that
isn't right is named in `problems` and left out, so its default is used.
*/
export const readSettings = (
  file: string = defaultSettingsPath()
): { values: Settings; problems: string[] } => {
  const { values: read, problems } = loadSettings(file, SETTINGS, { checks })
  const values: Settings =
    read.exportFolder === undefined
      ? read
      : { ...read, exportFolder: settingFolder(read.exportFolder, file) }

  return { values, problems }
}

/**
How to start: flags typed on the command line win over the file.
*/
export const startOptions = (
  settings: Settings,
  flags: Partial<StartOptions>
): StartOptions => {
  const defined = <T extends Record<string, unknown>>(values: T) =>
    Object.fromEntries(
      Object.entries(values).filter(([, value]) => value !== undefined)
    ) as Partial<T>
  return mergeOptions<StartOptions>(
    {
      output: undefined,
      stream: undefined,
      latency: undefined,
      undo: DEFAULT_UNDO_STEPS,
      tempo: undefined,
    },
    defined({
      output: settings.output,
      stream: settings.stream,
      latency: settings.latency,
      undo: settings.undo,
      tempo: settings.tempo,
    }),
    defined(flags)
  )
}
