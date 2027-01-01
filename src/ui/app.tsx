import { useApp, useInput, useWindowSize } from 'ink'
import React, {
  useEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
} from 'react'
import { copyTitle } from '@gfargo/tsoundkit/copies'
import {
  fxPart,
  headerParts as sharedHeaderParts,
  headerWidth,
  soundPart,
  unlessDefault,
  type HeaderPart,
  type HubState,
  type SoundState,
} from '@gfargo/tsoundkit/header'
import { syncNote, useHelp } from '@gfargo/tsoundkit/app-help'
import {
  Box,
  HeaderLine,
  helpFooterText,
  HelpScreen,
  MessageLine,
  Text,
  useFxState,
  useMessages,
} from '@gfargo/tsoundkit/ink'
import { actionKeyLabel, type SharedAction } from '@gfargo/tsoundkit/keymap'
import { noteName } from '@gfargo/tsoundkit/instrument'
import type { Looper } from '@gfargo/tsoundkit/looper'
import { loopPlaceText } from '@gfargo/tsoundkit/loop-text'
import { paramText, patchParam } from '@gfargo/tsoundkit/patches'
import { midiPart, type MidiInput } from '@gfargo/tsoundkit/midi-input'
import { keyPart } from '@gfargo/tsoundkit/scales'
import { barWait, type BarWait } from '@gfargo/tsoundkit/sync'
import { CannotSuspendError, suspendToShell } from '@gfargo/tsoundkit/terminal'
import { NOTE_EDIT_HINTS } from '@gfargo/tsoundkit/note-edit'
import { cellWidth, truncateCells } from '@gfargo/tsoundkit/text'
import { isTooSmall, TooSmallScreen } from '@gfargo/tsoundkit/too-small'
import { knobTurn } from '../midi.js'
import type { SynthMachine } from '../machine.js'
import { arpText } from '../panel.js'
import { KEYS } from '../keys.js'
import { Controls } from './controls.js'
import { HELP, helpNotesText, helpSections } from './help.js'
import Keyboard, { KEYBOARD_WIDTH } from './keyboard.js'
import NoteRoll from './note-roll.js'
import Panel from './panel.js'
import { COLORS, TOKENS } from './theme.js'

export type { HeaderPart } from '@gfargo/tsoundkit/header'

/**
The smallest window the layout fits in.
*/
export const MIN_COLUMNS = 40
export const MIN_ROWS = 18
const MINIMUM = { columns: MIN_COLUMNS, rows: MIN_ROWS }

/**
How often the screen redraws while something plays, in milliseconds.
*/
const FRAME_MS = 60

/**
Said once, the first time a key's release has to be guessed.
*/
export const RELEASES_NOTICE =
  'Key releases are estimated in this terminal: ? help says more'

/**
What the header needs of tFx's link: what tFx says about tSynth's strip,
and when that changes.
*/
type FxLink = {
  readonly state: HubState | undefined
  onStateChange(listener: (state: HubState | undefined) => void): () => void
}

/**
What the app needs of the MIDI devices.
*/
type MidiSource = Pick<MidiInput, 'listen' | 'devices'> &
  Partial<Pick<MidiInput, 'turned'>>

export type AppProps = {
  readonly machine: SynthMachine
  /**
  Write the loop to WAV and MIDI files; returns a message, at once or when
  the files are written.
  */
  readonly onExport?: () => string | Promise<string>
  /**
  How tSynth is linked to the other apps, in the most words that fit, with
  `--sync`.
  */
  readonly syncText?: (room: number) => string
  /**
  How the sound stands now: off, no player, or the player playing.
  */
  readonly sound?: () => SoundState
  /**
  The send to tFx, when tSynth sends.
  */
  readonly fx?: FxLink
  /**
  The MIDI keyboards that play tSynth.
  */
  readonly midi?: MidiSource
}

/**
Redraws on every change the machine reports, and while anything plays,
a few times a second, for the playhead and the notes sounding. While the
loop waits for the shared bar it is running too, so the beats counted down
to it redraw as they change.
*/
const useMachine = (machine: SynthMachine): void => {
  const [, redraw] = useReducer((version: number) => version + 1, 0)
  useEffect(
    () =>
      machine.listen(() => {
        redraw()
      }),
    [machine]
  )
  const busy =
    machine.looper.running ||
    machine.engine.arpeggiating ||
    machine.sounding.length > 0
  useEffect(() => {
    if (!busy) {
      return
    }

    const timer = setInterval(() => {
      redraw()
    }, FRAME_MS)
    return () => {
      clearInterval(timer)
    }
  }, [busy])
}

/**
Plays the machine from the MIDI devices, and says when one comes or goes.
Returns the names of those there now.
*/
const useMidi = (
  machine: SynthMachine,
  midi: MidiSource | undefined
): readonly string[] => {
  const [devices, setDevices] = useState(() => midi?.devices ?? [])
  useEffect(
    () =>
      midi?.listen({
        event(event) {
          machine.hearMidi(event)
          const turn = event.type === 'control' ? knobTurn(event) : undefined
          if (turn !== undefined && 'device' in event) {
            midi.turned?.(
              event.device,
              patchParam(turn.key).label,
              paramText(machine.patch, turn.key)
            )
          }
        },
        devices({ connected, gone }) {
          setDevices([...midi.devices])
          machine.messages.resolve('midi')
          if (gone.length > 0) {
            machine.midiGone()
          }

          machine.say(
            [
              connected.length > 0 && `${connected.join(', ')} connected`,
              gone.length > 0 && `${gone.join(', ')} unplugged`,
            ]
              .filter((text) => text !== false)
              .join('; ')
          )
        },
        problem(text) {
          machine.problem(text, 'midi')
        },
      }),
    [machine, midi]
  )
  return devices
}

export default function App({
  machine,
  onExport,
  syncText,
  sound,
  fx,
  midi,
}: AppProps) {
  useMachine(machine)
  const message = useMessages(machine.messages)
  const fxState = useFxState(fx)
  const midiDevices = useMidi(machine, midi)
  const { exit, suspendTerminal } = useApp()
  const controls = useMemo(
    () =>
      new Controls({
        machine,
        onExport,
        onQuit() {
          exit()
        },
        onSuspend() {
          suspendToShell(suspendTerminal).catch((error: unknown) => {
            machine.say(
              error instanceof CannotSuspendError
                ? `${error.message}: this terminal has no job control`
                : `Couldn't suspend: ${error instanceof Error ? error.message : String(error)}`
            )
          })
        },
      }),
    // The export callback only matters at start.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [machine]
  )
  const { showHelp, keyRelease } = useSyncExternalStore(
    controls.subscribe,
    controls.getState
  )
  const { columns, rows } = useWindowSize()

  useEffect(
    () => () => {
      controls.dispose()
    },
    [controls]
  )

  // Said once, as a notice, rather than kept in the header: once the line
  // is free, so it doesn't hide what the key that showed it did.
  useEffect(() => {
    if (keyRelease === 'estimated' && message === undefined) {
      machine.messages.notice(RELEASES_NOTICE, {
        once: 'releases',
        short: 'Key releases are estimated here',
      })
    }
  }, [keyRelease, machine, message])

  const width = columns > 0 ? columns : 80
  const height = rows > 0 ? rows : 24
  const tooSmall = isTooSmall({ columns: width, rows: height }, MINIMUM)
  const inner = width - 2
  const sync = syncText?.(Math.max(12, inner / 3))
  // The sections and notes name the keys the keys setting has put there,
  // which are set before the app starts.
  const sections = useMemo(() => helpSections(), [])
  const notes = useMemo(() => helpNotesText(midiDevices), [midiDevices])
  const syncLine = syncText?.(inner)
  // While the help is open, ↑ ↓ Page Up and Page Down turn its pages.
  const help = useHelp({
    ...HELP,
    open: showHelp && !tooSmall,
    sections,
    width: inner,
    height: height - 3,
    problems: machine.messages.recall(),
    notes,
    sync: syncLine === undefined ? undefined : syncNote(syncLine),
    keyRelease,
    keys: KEYS,
  })

  useInput((input, key) => {
    if (help.onKey(key)) {
      return
    }

    controls.handleInput(input, key, { tooSmall })
  })

  if (tooSmall) {
    const keepsGoing = machine.looper.running
      ? 'The loop keeps playing.'
      : undefined
    return (
      <TooSmallScreen
        app="tSynth"
        columns={width}
        rows={height}
        minimum={MINIMUM}
        keepsGoing={keepsGoing}
        keys={KEYS}
      />
    )
  }

  const { state } = machine
  // Header, play line, keyboard (2), message and footer.
  const fixed = 7
  const spare = height - fixed
  // A blank line under the header and over the play line, when they fit.
  const gaps = spare >= 15
  const panelHeight = spare - (gaps ? 2 : 0)

  return (
    <Box flexDirection="column" paddingX={1} height={height}>
      <Box flexShrink={0}>
        <Header
          machine={machine}
          inner={inner}
          context={{
            keyRelease,
            sync,
            sound: sound?.(),
            fx: fxState,
            midi: midiDevices,
          }}
        />
      </Box>
      {showHelp ? (
        <Box flexDirection="column" flexGrow={1} overflow="hidden">
          <HelpScreen {...help.props} />
        </Box>
      ) : (
        <Box flexDirection="column" flexGrow={1} overflow="hidden">
          <Box marginTop={gaps ? 1 : 0} flexShrink={0}>
            {machine.editor.active ? (
              <NoteRoll machine={machine} width={inner} height={panelHeight} />
            ) : (
              <Panel
                patch={state.patch}
                arp={state.arp}
                arpOn={state.arpOn}
                focus={machine.section}
                rowIndex={(section) => machine.rowIndex(section)}
                width={inner}
                height={panelHeight}
              />
            )}
          </Box>
          <Box flexGrow={1} />
          <Box flexShrink={0}>
            <PlayLine machine={machine} inner={inner} />
          </Box>
          <Box flexShrink={0} width={Math.min(inner, KEYBOARD_WIDTH)}>
            <Keyboard
              octave={state.octave}
              held={machine.heldNotes}
              sounding={machine.sounding}
            />
          </Box>
        </Box>
      )}
      <Box flexDirection="column" flexShrink={0}>
        <MessageLine message={message} width={inner} />
        <Text dimColor wrap="truncate-end">
          {footerText(showHelp, inner, {
            helpPages: help.pages,
            editing: machine.editor.active,
          })}
        </Text>
      </Box>
    </Box>
  )
}

/**
With `--sync`, Space (or Enter over a loop) starts the loop on the shared
beat's next bar, which can be a whole bar away. Until that bar is heard:
when it is and the time now, in seconds on the engine's clock, and the
tempo, to count down the beats. Undefined once the bar is heard, and always
on tSynth's own beat, where the loop starts at once.
*/
export const loopWait = (machine: SynthMachine): BarWait | undefined => {
  const { looper, engine } = machine
  if (
    looper.grid === undefined ||
    (looper.state !== 'playing' && looper.state !== 'overdub')
  ) {
    return undefined
  }

  const { heard } = looper
  if (looper.tickAt(heard) >= 0) {
    return undefined
  }

  return {
    startsAt: looper.frameAt(0) / engine.sampleRate,
    now: heard / engine.sampleRate,
    tempo: looper.tempo,
  }
}

/**
Where the loop is, in a few words, with a shorter wording for a narrow
window. While it waits for the shared bar (`wait`, from `loopWait`), the
beats until it starts instead, in at most `room` columns.
*/
export const loopText = (
  looper: Looper,
  { wait, room = Infinity }: { wait?: BarWait; room?: number } = {}
): HeaderPart => {
  switch (looper.state) {
    case 'stopped': {
      return looper.hasLoop
        ? {
            text: `■ ${barsText(looper.bars)} loop`,
            short: `■ ${barsText(looper.bars)}`,
          }
        : { text: '■ no loop', dim: true }
    }

    case 'armed': {
      return {
        text: '● REC on your first note',
        short: '● REC',
        shorten: 4,
        bold: true,
        color: TOKENS.record,
      }
    }

    case 'first': {
      return {
        text: `● REC bar ${looper.recordedBars()}`,
        short: '● REC',
        bold: true,
        color: TOKENS.record,
      }
    }

    case 'playing':
    case 'overdub': {
      const label = looper.state === 'playing' ? '▶ ' : '● overdub '
      const waiting =
        wait === undefined
          ? undefined
          : barWait({ ...wait, room: room - cellWidth(label) })
      if (waiting !== undefined) {
        return { text: `${label}${waiting}`, bold: true, color: TOKENS.wait }
      }

      const { bar, beat } = looper.beatAt()
      const at = `${bar}.${beat}`
      const where = `${at} of ${barsText(looper.bars)}`
      return looper.state === 'playing'
        ? {
            text: `▶ ${where}`,
            short: `▶ ${at}`,
            bold: true,
            color: TOKENS.playing,
          }
        : {
            text: `● ${where} overdub`,
            short: `● ${at} dub`,
            shorten: 4,
            bold: true,
            color: TOKENS.record,
          }
    }
  }
}

const barsText = (bars: number): string =>
  `${bars} ${bars === 1 ? 'bar' : 'bars'}`

/**
The patch's name with "*" once it has been changed, cut to `room` cells.
*/
const patchText = (name: string, edited: boolean, room: number): string =>
  `${truncateCells(name, Math.max(1, room))}${edited ? '*' : ''}`

/**
What else the header needs to know: how the sound stands and how tFx plays
tSynth, when it does.
*/
export type HeaderContext = {
  readonly keyRelease?: string
  readonly sync?: string
  readonly sound?: SoundState
  readonly fx?: HubState
  /**
  The MIDI keyboards that play tSynth, by name.
  */
  readonly midi?: readonly string[]
}

/**
The header's parts, in order, for a header `width` columns wide. Only what
is unusual shows: the click when it's off, the grid when it's on, the sound
only when there's a problem with it.
*/
export const headerParts = (
  machine: SynthMachine,
  { sync, sound, fx, midi = [] }: HeaderContext = {},
  width = Infinity
): HeaderPart[] => {
  const { looper } = machine
  const layers = looper.layerCount
  const place = loopPlaceText(looper)
  const wait = loopWait(machine)
  const loop = loopText(looper, { wait })
  const { name } = machine.patch
  const { edited } = machine
  const shown = sharedHeaderParts([
    // The name makes way for the rest last of all, as tPiano's does.
    { text: copyTitle('tSynth'), bold: true, color: COLORS.brand, drop: 0 },
    // A long patch name is cut before anything else goes.
    {
      text: patchText(name, edited, Infinity),
      short: patchText(name, edited, 10),
      shorten: 9,
      bold: true,
    },
    machine.muted && { text: 'muted', bold: true, color: TOKENS.muted },
    sound !== undefined && soundPart(sound),
    loop,
    layers > 1 && { text: `${layers} layers`, dim: true, drop: 3 },
    place !== undefined && { text: place, dim: true, drop: 4 },
    {
      text: `${Math.round(looper.tempo)} BPM`,
      short: `${Math.round(looper.tempo)}`,
    },
    unlessDefault(looper.metronome, true, {
      text: 'click off',
      dim: true,
      drop: 2,
    }),
    looper.quantize !== 'off' && {
      text: `snap ${looper.quantize}`,
      drop: 4,
    },
    sync !== undefined && { text: sync, dim: true, drop: 1 },
    keyPart(),
    midiPart(midi, { playing: machine.playing }),
    fxPart(fx),
  ])
  if (wait === undefined) {
    return shown
  }

  // The countdown takes the room the rest leave, so nothing else comes or
  // goes while it counts.
  const room = width - headerWidth(shown) + cellWidth(loop.text)
  const counted = loopText(looper, { wait, room })
  return shown.map((part) => (part === loop ? counted : part))
}

function Header({
  machine,
  inner,
  context,
}: {
  readonly machine: SynthMachine
  readonly inner: number
  readonly context: HeaderContext
}) {
  return (
    <HeaderLine parts={headerParts(machine, context, inner)} width={inner} />
  )
}

/**
The keys' range, the chord a key plays, the arpeggiator, and the chord
the held notes make.
*/
export const playParts = (machine: SynthMachine): string[] => {
  const { state } = machine
  const low = (state.octave + 1) * 12
  const { arp } = state
  return [
    `keys ${noteName(low)}–${noteName(low + 17)}`,
    state.chord === undefined ? 'one note a key' : `chord ${state.chord}`,
    state.arpOn
      ? `arp ${arp.mode} ${arp.rate}${arp.octaves > 1 ? ` ×${arp.octaves}` : ''}${
          arp.hold ? ' hold' : ''
        } gate ${arpText(arp, 'gate')}`
      : 'arp off',
  ]
}

function PlayLine({
  machine,
  inner,
}: {
  readonly machine: SynthMachine
  readonly inner: number
}) {
  const parts = playParts(machine)
  const { chord } = machine
  const text = parts.join('  ')
  return (
    <Text wrap="truncate-end">
      <Text dimColor>{text}</Text>
      {chord !== undefined &&
      cellWidth(text) + 4 + cellWidth(chord) <= inner ? (
        <Text bold color={COLORS.held}>{`  ♪ ${chord}`}</Text>
      ) : null}
    </Text>
  )
}

/**
The keys line at the bottom.
*/
export const footerText = (
  showHelp: boolean,
  inner: number,
  {
    helpPages = 1,
    editing = false,
  }: { helpPages?: number; editing?: boolean } = {}
): string => {
  if (showHelp) {
    return helpFooterText(helpPages, inner, KEYS)
  }

  if (editing) {
    return (
      NOTE_EDIT_HINTS.find((text) => cellWidth(text) <= inner) ??
      NOTE_EDIT_HINTS.at(-1)!
    )
  }

  const key = (action: SharedAction) =>
    actionKeyLabel(KEYS, action, { first: true })
  const rec = `${key('record')} rec  ${key('playStop')} play  ${key('help')} help`
  const choices = [
    `A–' play  Tab ↑↓←→ sound  V patch  Q arp  ${rec}`,
    `A–' play  Tab ↑↓←→ sound  ${rec}`,
    rec,
  ]
  return choices.find((text) => cellWidth(text) <= inner) ?? choices.at(-1)!
}
