#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { claimCopy, copyFile } from '@gfargo/tsoundkit/copies'
import { Autosaver, saveProblems } from '@gfargo/tsoundkit/autosave'
import type { SoundState } from '@gfargo/tsoundkit/header'
import {
  boundKeysHelp,
  keyReleaseHelpText,
  keysHelpText,
  settingsHelpText,
  soundHelpText,
  syncHelpText,
} from '@gfargo/tsoundkit/help-text'
import { renderApp } from '@gfargo/tsoundkit/start'
import { runUntilExit } from '@gfargo/tsoundkit/terminal'
import { applyTheme } from '@gfargo/tsoundkit/theme'
import { remindOfUpdate } from '@gfargo/tsoundkit/updates'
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
import { followJam } from '@gfargo/tsoundkit/jam'
import { startInKey } from '@gfargo/tsoundkit/scales'
import { layersText, loopName } from '@gfargo/tsoundkit/loop-text'
import { openMidiInput } from '@gfargo/tsoundkit/midi-input'
import { latencyProblem, rangeCheck } from '@gfargo/tsoundkit/settings'
import {
  DEFAULT_UNDO_STEPS,
  MAX_UNDO_STEPS,
  undoBudgetProblem,
} from '@gfargo/tsoundkit/undo'
import { checkTerminal, readFlags } from '@gfargo/tsoundkit/cli'
import meow from 'meow'
import React from 'react'
import {
  actionKeyLabel,
  applyKeysSetting,
  type SharedAction,
} from '@gfargo/tsoundkit/keymap'
import { syncMessages } from '@gfargo/tsoundkit/sync'
import {
  exportProgressText,
  exportWav,
  nothingSavedText,
} from '@gfargo/tsoundkit/wav-export'
import { fileReason } from '@gfargo/tsoundkit/text'
import { SynthEngine } from './engine.js'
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
import { controllerShow } from './lights.js'
import { SynthMachine } from './machine.js'
import { MIDI_PARTS } from './midi.js'
import { openOutput, outputNameProblem, SAMPLE_RATE } from './output.js'
import {
  defaultSettingsPath,
  midiProblem,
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
import { joinOthers, streamClock, SYNC_APP, SynthSync } from './sync.js'
import App from './ui/app.js'
import { helpSections } from './ui/help.js'

const loopFile = loopPath('tsynth')
const stateFile = defaultStatePath()

/* eslint-disable unicorn/no-incorrect-template-string-interpolation -- the help shows literal {rate} placeholders */
/**
The first key of a shared action, as the keys setting left it, for the help.
*/
const firstKey = (action: SharedAction): string =>
  actionKeyLabel(KEYS, action, { first: true })

/**
The --help text. Built only for --help, once the keys setting is applied,
so it lists the keys as the user bound them.
*/
const helpText = (): string =>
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
    --undo           Notes ${firstKey('takeBackNote')} can take back, 0-${MAX_UNDO_STEPS} (default ${DEFAULT_UNDO_STEPS})
    --sync           Play in time with tPiano, tDrums, tBass or tBand
                     running with --sync in another terminal
    --key            Keep what you play in a scale: a key next to it plays the
                     nearest note in it. A scale such as "D celtic" or "Am",
                     an instrument such as "C harmonica" or "D whistle", or
                     its notes, as in "D E F G A C"
    --midi           Which MIDI keyboards play it: auto (default: every one
                     plugged in, now or later), off, or part of a device's
                     name, such as --midi keystep; and which parts of it,
                     such as auto:keys or keystep:keys+knobs. In a jam (--sync)
                     it plays only while it's the app picked with the device or
                     track buttons, as auto:active+active-knobs does; auto:all
                     plays it always
    --no-fx          Don't send to tFx (sends only while tFx is running)
    --fresh          Start on an empty loop; the last one stays in its place
    --loops          With export: how many times to play the loop, 1-${MAX_LOOPS}
                     (default 1)
    --force          With export: replace the file if it already exists

  Your sounds
    V picks another patch; arrows and Tab change its settings as it
    plays. Switching away from a patch you changed says so, and ${firstKey('bringBack')}
    brings it back. Shift+1 to Shift+4 keep it on a number key; the patch you
    play, your kept patches and the arpeggiator are saved as you go in
    ${stateFile}

  MIDI keyboards
    A MIDI keyboard plays every note it has, as hard as you strike it,
    through the chord shape, the arpeggiator and into the loop. Its sustain
    pedal holds its notes and its mod wheel adds vibrato. Its knobs, from
    the left, turn the cutoff, resonance, filter envelope amount, attack,
    release, LFO rate, LFO to filter and volume.
    Drum pads are left out: --midi auto:keys+pads+knobs plays them too.

  Your loop
    ${firstKey('record')} records from your first note. ${firstKey('record')} again closes the loop and
    keeps recording over it, a layer each pass; ${firstKey('record')} once more just plays.
    ${keysFor('clear')} twice clears it, and ${firstKey('takeBackNote')} brings it back.
    There are four loops: , and . go to the others, and > copies this one
    into an empty one. 6 keeps what you just played, though nothing was
    recording.
    The loop is saved as you go in
    ${loopFile}
    and opens, stopped, at the next start: ${firstKey('playStop')} plays it. tsynth export
    writes it out with the patch you're playing.

${soundHelpText('tSynth')}

${settingsHelpText({
  boundKeys: true,
  file: defaultSettingsPath(),
  flags: ['output', 'stream', 'latency', 'undo', 'tempo', 'midi'],
  keysExample: { action: 'record', key: 'n' },
  more: '"exportFolder" sets where the export key and tsynth export (with no file named) save.',
})}

${syncHelpText('tSynth', {
  starts:
    'the loop starts on the next bar, the arpeggiator steps in time with the beat',
  more: "Until the loop's first bar, the top line counts down the beats to it.",
})}

${keyReleaseHelpText(
  'Holding notes',
  'A note sounds for as long as you hold its key in',
  'R holds the arpeggio after you let go; held while you record over the loop, one pass goes in and the loop plays it.'
)}

  Colors
    tSynth asks the terminal for its background and draws in dark or light
    colors to suit; "theme": "dark" or "light" in the settings file picks
    one. Set NO_COLOR to draw without colors. Held keys and the picked
    setting then show in reverse video.
${keysHelpText(helpSections())}
`

const cli = readFlags(
  (_argv, help = '') =>
    meow(help, {
      importMeta: import.meta,
      flags: FLAGS,
    }),
  {
    ...LAUNCH,
    help: boundKeysHelp(
      KEYS,
      { file: defaultSettingsPath(), own: APP_KEYS, app: 'tSynth' },
      helpText
    ),
  }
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
  commandProblem('--stream', cli.flags.stream) ??
  midiProblem(cli.flags.midi) ??
  startInKey(cli.flags.key)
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

// A second tSynth goes by a name of its own, and keeps its own patches and
// loop. An export reads the first's.
if (cli.input.length === 0) {
  await claimCopy(SYNC_APP)
}

const ownState = copyFile(SYNC_APP, stateFile)
const ownLoop = copyFile(SYNC_APP, loopFile)
const loaded = loadState(ownState)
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
    fail(`Couldn't write ${file}: ${fileReason(error)}`)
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
  midi: cli.flags.midi,
})

// Each tSynth has a file of its own. This is for when it couldn't tell that
// another is open, so that two don't write over each other's loop.
const loopLock = lockLoop(ownLoop)
if (loopLock.held) {
  process.once('exit', loopLock.release)
} else {
  problems.push({
    text: "Another tSynth is open, so this one's loop isn't kept",
    id: 'loop',
  })
}

const kept = loopLock.held ? readLoop(ownLoop) : {}
if (kept.problem !== undefined) {
  problems.push({ text: kept.problem, id: 'loop', short: kept.short })
}

const engine = new SynthEngine(SAMPLE_RATE, state.patch, state.arp)
const [{ output, problems: soundProblems }, link, midi] = await Promise.all([
  // Plays the same sound; also sends a copy to tFx while it's running.
  openOutput(engine, {
    fx: cli.flags.fx && { app: 'tsynth' },
    prefer: options.output,
    stream: options.stream,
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
  // Those plugged in later play too. Where MIDI can't load, tSynth runs
  // without it, and says so only when a device was asked for.
  openMidiInput({ want: options.midi, only: MIDI_PARTS }),
])
if (midi.problem !== undefined) {
  problems.push({ text: midi.problem, id: 'midi' })
}

if (output.kind !== 'stream' && soundProblems.length > 0) {
  problems.push({ text: `Sound: ${soundProblems.join('; ')}`, id: 'sound' })
}

engine.heardFrame = () => output.heardFrame()
let latestState = state
const saveProblem = (error: Error) =>
  `Couldn't save patches to ${ownState}: ${fileReason(error)}`
// Replaced once the machine exists, to show the problem on screen.
let showProblem = (_message: string, _id: string): void => undefined
// Saves a moment after a change, and on quit. A file that couldn't be read
// or copied aside is left alone. A failed save shows until one works.
const saver = new Autosaver({
  file: ownState,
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
  fresh: cli.flags.fresh,
  onStateChange(next) {
    latestState = next
    saver.change()
  },
})
if (kept.loop !== undefined && !cli.flags.fresh) {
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
      file: ownLoop,
      saved: kept.text,
      broken: kept.broken,
      onError(error) {
        showProblem(`Couldn't keep the loop: ${fileReason(error)}`, 'keep')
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

// The controller's buttons, and in a jam whose turn it is to be played.
const leaveJam = followJam({
  app: SYNC_APP,
  input: midi.input,
  link: link?.jam,
  button(button) {
    machine.pressButton(button)
  },
  playing: () => machine.looper.running,
  held: {
    undo() {
      machine.clearHeld()
    },
    nextTrack() {
      machine.copyLoop()
    },
    quantize() {
      machine.holdQuantize()
    },
    // While a take is recorded, Loop ends it as it goes down.
    get loop() {
      return machine.looper.recordingNow
        ? undefined
        : () => {
            machine.doubleLoop('Undo')
          }
    },
  },
  stop() {
    machine.stop()
  },
  changed({ active, app }) {
    machine.setPlaying(app, active)
  },
  level(text) {
    machine.say(text)
  },
  key(text) {
    machine.say(text)
  },
  sounding: () => (machine.muted ? [] : machine.sounding),
})

// Its screen says what the synth is doing.
const showOnController = () => {
  midi.input?.show(
    controllerShow({
      loop: machine.looper.state,
      muted: machine.muted,
      patch: machine.patch.name,
      loops: [loopName(machine.looper), layersText(machine.looper)],
    })
  )
}

showOnController()
machine.listen(showOnController)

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
const soundState = (): SoundState => output.sound

// Light or dark: the theme setting, or else the terminal's background.
await applyTheme(settings.theme)

const app = renderApp(
  <App
    machine={machine}
    syncText={sync === undefined ? undefined : (room) => sync.status(room)}
    midi={midi.input}
    fx={output.fxSend}
    sound={soundState}
    onExport={onExport}
  />
)

const shutDown = (): boolean => {
  leaveJam()
  // An open device would keep the process alive.
  midi.input?.close()
  sync?.close()
  loopKeeper?.close()
  machine.dispose()
  output.close()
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

// Looked up in the background, once a day, and quiet when there's nothing new.
void remindOfUpdate({
  app: 'tSynth',
  from: import.meta.url,
  say(text) {
    machine.say(text)
  },
})

// However tSynth ends: quitting, Ctrl+C sent as a signal, a closed window,
// a kill, or an error while drawing. Ink puts the terminal back, then the
// patches and the loop are saved before the process exits.
await runUntilExit(app, shutDown)
