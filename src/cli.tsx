#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { render } from 'ink'
import { Autosaver, saveProblems } from '@gfargo/tsoundkit/autosave'
import { FxSend } from '@gfargo/tsoundkit/fx-link'
import type { SoundState } from '@gfargo/tsoundkit/header'
import { KITTY_KEYBOARD } from '@gfargo/tsoundkit/keys'
import { runUntilExit } from '@gfargo/tsoundkit/terminal'
import {
  detectTheme,
  setTheme,
  type ThemeSetting,
} from '@gfargo/tsoundkit/theme'
import {
  describeLoop,
  keepLoop,
  lockLoop,
  loopPath,
  readLoop,
  type KeptLoop,
} from '@gfargo/tsoundkit/loop-file'
import {
  exportTarget,
  newExport,
  savedText,
  type ExportTarget,
} from '@gfargo/tsoundkit/export-file'
import { PATCHES, type Patch } from '@gfargo/tsoundkit/patches'
import { commandProblem } from '@gfargo/tsoundkit/players'
import { latencyProblem, rangeCheck } from '@gfargo/tsoundkit/settings'
import {
  DEFAULT_UNDO_STEPS,
  MAX_UNDO_STEPS,
  undoBudgetProblem,
} from '@gfargo/tsoundkit/undo'
import { checkTerminal, readFlags } from '@gfargo/tsoundkit/cli'
import meow from 'meow'
import React from 'react'
import { actionKeyLabel, applyKeysSetting } from '@gfargo/tsoundkit/keymap'
import { syncMessages } from '@gfargo/tsoundkit/sync'
import {
  exportProgressText,
  exportWav,
  nothingSavedText,
} from '@gfargo/tsoundkit/wav-export'
import { CHANNELS, SynthEngine } from './engine.js'
import {
  EXPORT_RATE,
  exportFormat,
  exportSeconds,
  loopToMidi,
  MAX_LOOPS,
  renderLoop,
  wavProblem,
} from './export.js'
import { FLAGS, LAUNCH } from './flags.js'
import { APP_KEYS, KEYS, keysFor } from './keys.js'
import { SynthMachine } from './machine.js'
import { openOutput, outputNameProblem, SAMPLE_RATE } from './output.js'
import {
  defaultSettingsPath,
  readSettings,
  startOptions,
  tempoProblem,
} from './settings.js'
import {
  defaultStatePath,
  findPatch,
  loadState,
  serializeState,
} from './state.js'
import { joinOthers, streamClock, SynthSync } from './sync.js'
import App from './ui/app.js'
import { helpSections, helpTextLine } from './ui/help.js'

const loopFile = loopPath('tsynth')
const stateFile = defaultStatePath()

/* eslint-disable unicorn/no-incorrect-template-string-interpolation -- the help shows literal {rate} placeholders */
const cli = readFlags(
  () =>
    meow(
      `
  Usage
    $ tsynth                   Play
    $ tsynth patches           List the patches tSynth comes with
    $ tsynth export [file]     Write your loop to a .wav or .mid file; with no
                               file named, a .wav in your exportFolder setting

  Options
    --patch, -p      Patch to start on, by number or name (see tsynth patches)
    --tempo, -t      Tempo in BPM, 40-240
    --output         Sound output to use: pacat, aplay, sox, ffplay, ..., or none
    --stream         Custom command that plays raw audio from stdin,
                     e.g. "pacat --raw --rate={rate} --channels={channels}"
    --latency        Output latency in seconds, to line up recorded notes
    --undo           Notes Backspace can take back, 0-${MAX_UNDO_STEPS} (default ${DEFAULT_UNDO_STEPS})
    --sync           Play in time with tPiano, tDrums, tBass or tBand
                     running with --sync in another terminal
    --no-fx          Don't send to tFx (sends only while tFx is running)
    --fresh          Start without the loop kept from last time; it stays
                     kept until you record a new one
    --loops          With export: how many times to play the loop, 1-${MAX_LOOPS}
                     (default 1)
    --force          With export: replace the file if it already exists

  Your sounds
    V picks another patch; arrows and Tab change its settings as it
    plays. Switching away from a patch you changed says so, and Ctrl+Y
    brings it back. Shift+1 to Shift+4 keep it on a number key; the patch you
    play, your kept patches and the arpeggiator are saved as you go in
    ${stateFile}

  Your loop
    Enter records from your first note. Enter again closes the loop and
    keeps recording over it, a layer each pass; Enter once more just plays.
    ${keysFor('clear')} twice clears it, and Backspace brings it back.
    The loop is saved as you go in
    ${loopFile}
    and opens, stopped, at the next start: Space plays it. tsynth export
    writes it out with the patch you're playing.

  Sound
    tSynth makes its own audio and streams it to a player on your PATH:
    pacat or aplay on Linux, SoX (play) or ffplay anywhere. Install SoX
    for the best sound: brew install sox, apt install sox, or
    winget install sox.

  Settings
    Defaults for --output, --stream, --latency, --undo and --tempo, and
    "theme" (auto, dark or light), can be kept in ${defaultSettingsPath()}
    as JSON, e.g. {"output": "sox", "latency": 0.06}. "exportFolder" sets
    where the export key and tsynth export (with no file named) save.
    "playerBuffer" (1 to 4, default 1) makes the sound player's buffer
    bigger for fewer dropouts. "keys" moves the shared keys, e.g.
    {"keys": {"record": "r"}}; the keys listed below are the defaults.
    Flags typed on the command line win.

  Playing together
    Start tSynth, tPiano, tDrums, tBass or tBand with --sync in separate
    terminals. The first one leads and the others follow its beat; the loop
    starts on the next bar, the arpeggiator steps in time with the beat, and
    a tempo change in any of them reaches all of them. Until the loop's first
    bar, the top line counts down the beats to it.

  Holding notes
    A note sounds for as long as you hold its key in a terminal that reports
    key releases (kitty keyboard protocol): kitty, Ghostty, WezTerm, iTerm2,
    Alacritty, foot, Windows Terminal 1.25+ or VS Code. Elsewhere releases
    are estimated. R holds the arpeggio after you let go; held while you
    record over the loop, one pass goes in and the loop plays it.

  Colors
    tSynth asks the terminal for its background and draws in dark or light
    colors to suit; "theme": "dark" or "light" in the settings file picks
    one. Set NO_COLOR to draw without colors. Held keys and the picked
    setting then show in reverse video.
${helpSections()
  .map(
    ([title, keys]) =>
      `\n  Keys: ${title.toLowerCase()}\n${keys
        .map(([key, what]) => helpTextLine(key, what))
        .join('\n')}`
  )
  .join('\n')}
`,
      {
        importMeta: import.meta,
        flags: FLAGS,
      }
    ),
  LAUNCH
)
/* eslint-enable unicorn/no-incorrect-template-string-interpolation -- end of help text */

const fail = (message: string): never => {
  console.error(message)
  process.exit(1)
}

const loopsReason = rangeCheck(1, MAX_LOOPS, { wholeNumber: true })(
  cli.flags.loops
)
const loopsProblem =
  loopsReason === undefined ? undefined : `--loops ${loopsReason}`
const flagProblem =
  loopsProblem ??
  (cli.flags.undo === undefined
    ? undefined
    : undoBudgetProblem(cli.flags.undo)) ??
  tempoProblem(cli.flags.tempo) ??
  latencyProblem(cli.flags.latency) ??
  outputNameProblem(cli.flags.output) ??
  commandProblem('--stream', cli.flags.stream)
if (flagProblem !== undefined) {
  fail(flagProblem)
}

const picked =
  cli.flags.patch === undefined ? undefined : findPatch(cli.flags.patch)
if (picked === undefined && cli.flags.patch !== undefined) {
  fail(`There's no patch "${cli.flags.patch}". Run tsynth patches to see them.`)
}

if (cli.input[0] === 'patches') {
  for (const [index, patch] of PATCHES.entries()) {
    console.log(`${String(index + 1).padStart(4)}  ${patch.name}`)
  }

  process.exit(0)
}

const loaded = loadState(stateFile)
let { state } = loaded
if (picked !== undefined) {
  state = {
    ...state,
    patch: picked.patch,
    source: { kind: 'factory', index: picked.index },
  }
}

/**
What went wrong at start, shown until Esc and listed in the help.
*/
const problems: Array<{ text: string; id: string; short?: string }> = []
/**
What to say at start, for a few seconds.
*/
const notices: string[] = []

/**
Write the loop to `file`, `loops` times through, as WAV with `patch` or as
MIDI. `replace` false refuses to write over a file that's there. A WAV is
rendered and written in slices, so the app keeps drawing and playing, and
`onProgress` hears how far it has got.
*/
const writeExport = async (
  file: string,
  loop: KeptLoop,
  patch: Patch,
  {
    replace = false,
    loops = 1,
    onProgress,
  }: {
    replace?: boolean
    loops?: number
    onProgress?: (fraction: number) => void
  } = {}
): Promise<void> => {
  if (exportFormat(file) === 'mid') {
    await fs.promises.writeFile(file, loopToMidi(loop, { loops }), {
      flag: replace ? 'w' : 'wx',
    })
    return
  }

  await exportWav(file, renderLoop(loop, patch, { loops }), {
    sampleRate: EXPORT_RATE,
    seconds: exportSeconds(loop, loops),
    replace,
    onProgress,
  })
}

if (cli.input[0] === 'export') {
  // With no file named, the loop goes in the exportFolder setting, as the 9
  // key does; a path typed here is taken from the folder you're in.
  const { values: exportSettings, problems: exportProblems } = readSettings()
  for (const problem of exportProblems) {
    console.error(problem)
  }

  const {
    loop,
    problem = 'No loop kept yet. Record one in tSynth (Enter, play, Enter), then export.',
  } = readLoop(loopFile)
  if (loop === undefined) {
    fail(problem)
  }

  const kept = loop!
  const target = exportTarget({
    named: cli.input[1],
    force: cli.flags.force,
    folder: exportSettings.exportFolder,
    name: 'tsynth-loop',
  })
  if ('problem' in target) {
    fail(target.problem)
  }

  const { file, named, replace } = target as ExportTarget
  const format = exportFormat(file)
  if (format === undefined) {
    fail(
      `Can't export to ${path.basename(file)}: tSynth writes .wav or .mid files.`
    )
  }

  const tooLong =
    format === 'wav' ? wavProblem(kept, cli.flags.loops) : undefined
  if (tooLong !== undefined) {
    fail(tooLong)
  }

  try {
    if (!named) {
      // The exportFolder setting may name a folder that isn't there yet.
      await fs.promises.mkdir(path.dirname(file), { recursive: true })
    }

    await writeExport(file, kept, state.patch, {
      replace,
      loops: cli.flags.loops,
    })
  } catch (error) {
    fail(`Couldn't write ${file}: ${(error as Error).message}`)
  }

  console.log(
    format === 'wav'
      ? `Wrote the loop (${describeLoop(kept)}) with ${state.patch.name} to ${file}`
      : `Wrote the loop (${describeLoop(kept)}) to ${file}`
  )
  process.exit(0)
} else if (cli.input.length > 0) {
  fail(`Unknown command "${cli.input[0]}". Run tsynth --help.`)
}

// Checked after the flags, so a mistyped flag in a script is named as such
// rather than as a missing terminal.
checkTerminal(LAUNCH)

const { values: settings, problems: settingsProblems } = readSettings()
// The user's keys for the shared actions, before anything shows a key.
const keyProblems = applyKeysSetting(KEYS, settings.keys, {
  own: APP_KEYS,
  app: 'tSynth',
  source: defaultSettingsPath(),
})
for (const text of [...settingsProblems, ...keyProblems]) {
  problems.push({ text, id: text })
}

if (loaded.problem !== undefined) {
  problems.push({ text: loaded.problem, id: 'patches', short: loaded.short })
}

const options = startOptions(settings, {
  output: cli.flags.output,
  stream: cli.flags.stream,
  latency: cli.flags.latency,
  undo: cli.flags.undo,
  tempo: cli.flags.tempo,
})

// Only one tSynth keeps the loop at a time, so two don't write over each
// other's.
const loopLock = lockLoop(loopFile)
if (loopLock.held) {
  process.once('exit', loopLock.release)
} else {
  problems.push({
    text: "Another tSynth is open, so this one's loop isn't kept",
    id: 'loop',
  })
}

const kept = cli.flags.fresh || !loopLock.held ? {} : readLoop(loopFile)
if (kept.problem !== undefined) {
  problems.push({ text: kept.problem, id: 'loop' })
}

const engine = new SynthEngine(SAMPLE_RATE, state.patch, state.arp)
// Plays the same sound; also sends a copy to tFx while it's running.
const fxSend = cli.flags.fx
  ? new FxSend(engine, {
      app: 'tsynth',
      sampleRate: SAMPLE_RATE,
      channels: CHANNELS,
    })
  : undefined
const [{ output, problems: soundProblems }, link] = await Promise.all([
  openOutput(fxSend ?? engine, {
    prefer: options.output,
    streamCommand: options.stream,
    latency: options.latency,
    playerBuffer: options.playerBuffer,
  }),
  cli.flags.sync
    ? joinOthers(options.tempo ?? kept.loop?.tempo ?? 120).catch(() => {
        problems.push({
          text: syncMessages.unreachable('tSynth'),
          id: 'sync',
        })
        return undefined
      })
    : undefined,
])
if (output.kind !== 'stream' && soundProblems.length > 0) {
  problems.push({ text: `Sound: ${soundProblems.join('; ')}`, id: 'sound' })
}

engine.heardFrame = () => output.heardFrame()
if (fxSend) {
  fxSend.heardFrame = () => output.heardFrame()
}

let latestState = state
const saveProblem = (error: Error) =>
  `Couldn't save patches to ${stateFile}: ${error.message}`
// Replaced once the machine exists, to show the problem on screen.
let showProblem = (_message: string, _id: string): void => undefined
// Saves a moment after a change, and on quit. A file that couldn't be read
// or copied aside is left alone. A failed save shows until one works.
const saver = new Autosaver({
  file: stateFile,
  content: () => (loaded.keep ? undefined : serializeState(latestState)),
  saved: loaded.isNew ? undefined : serializeState(state),
  ...saveProblems(() => machine.messages, { text: saveProblem }),
})

const machine = new SynthMachine({
  engine,
  output,
  state,
  undo: options.undo,
  tempo: options.tempo,
  loop: kept.loop,
  onStateChange(next) {
    latestState = next
    saver.change()
  },
})
if (kept.loop !== undefined) {
  if (options.tempo !== undefined) {
    machine.looper.setTempo(options.tempo)
  }

  notices.push(
    `Your last loop is open (${describeLoop(kept.loop)}): ${actionKeyLabel(KEYS, 'playStop', { first: true })} plays it`
  )
}

const loopKeeper = loopLock.held
  ? keepLoop({
      looper: machine.looper,
      file: loopFile,
      saved: kept.text,
      broken: kept.broken,
      onError(error) {
        showProblem(`Couldn't keep the loop: ${error.message}`, 'keep')
      },
    })
  : undefined

const sync =
  link === undefined
    ? undefined
    : new SynthSync({
        link,
        clock: streamClock(link, output.stream, SAMPLE_RATE),
        looper: machine.looper,
        say(message) {
          machine.say(message)
        },
        problem(message) {
          machine.problem(message, 'sync tempo')
        },
        resolve() {
          machine.messages.resolve('sync tempo')
        },
        changed() {
          machine.changed()
        },
      })

output.onProblem = (message) => {
  machine.problem(message, 'sound')
}

output.onNotice = (message) => {
  machine.messages.resolve('sound')
  machine.changed()
  machine.say(message)
}

showProblem = (message, id) => {
  machine.problem(message, id)
}

for (const { text, id, short } of problems) {
  machine.problem(text, id, short)
}

for (const text of notices) {
  machine.say(text)
}

/**
The export key: the loop once through, as WAV with the patch playing now,
and as MIDI.
*/
const onExport = async (): Promise<string> => {
  const loop = machine.looper.kept()
  if (loop === undefined) {
    return `No loop to export yet: ${actionKeyLabel(KEYS, 'record', { first: true })} records one`
  }

  const tooLong = wavProblem(loop)
  if (tooLong !== undefined) {
    return tooLong
  }

  // The exportFolder setting, or the folder tSynth started in; two presses
  // in the same second get their own files.
  const target = await newExport({
    folder: settings.exportFolder,
    name: 'tsynth-loop',
  })
  const { patch } = machine
  const name = path.basename(target.file('.wav'))
  try {
    await writeExport(target.file('.wav'), loop, patch, {
      onProgress(fraction) {
        machine.say(exportProgressText(name, fraction))
      },
    })
    await writeExport(target.file('.mid'), loop, patch)
  } catch (error) {
    return nothingSavedText(error, { file: target.file('.wav') })
  }

  return savedText(target)
}

/**
How the sound stands, for the header: it shows only a problem.
*/
const soundState = (): SoundState =>
  output.noPlayer
    ? { noPlayer: true }
    : output.name === 'off'
      ? { off: true }
      : { player: output.name }

// Light or dark: the theme setting, or else the terminal's background.
setTheme(
  await detectTheme({ setting: settings.theme as ThemeSetting | undefined })
)

// Ink asks the terminal about key-release support as soon as it starts,
// before its input hook switches the terminal to raw mode. Switching early
// keeps the terminal's answer from being echoed onto the screen.
if (process.stdin.isTTY) {
  process.stdin.setRawMode(true)
}

const app = render(
  <App
    machine={machine}
    syncText={sync === undefined ? undefined : (room) => sync.status(room)}
    fx={fxSend}
    sound={soundState}
    onExport={onExport}
  />,
  {
    alternateScreen: true,
    exitOnCtrlC: false,
    kittyKeyboard: KITTY_KEYBOARD,
    incrementalRendering: true,
  }
)

const shutDown = (): boolean => {
  sync?.close()
  loopKeeper?.close()
  machine.dispose()
  output.close()
  fxSend?.close()
  saver.close()
  const { problem } = saver
  if (problem === undefined) {
    return true
  }

  try {
    console.error(saveProblem(problem))
  } catch {
    // The terminal may already be gone.
  }

  return false
}

// However tSynth ends: quitting, Ctrl+C sent as a signal, a closed window,
// a kill, or an error while drawing. Ink puts the terminal back, then the
// patches and the loop are saved before the process exits.
await runUntilExit(app, shutDown)
