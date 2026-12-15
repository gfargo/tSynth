import { useApp, useInput, useWindowSize } from 'ink'
import React, {
  useEffect,
  useMemo,
  useReducer,
  useState,
  useSyncExternalStore,
} from 'react'
import { Box, Text } from '@gfargo/tsoundkit/ink'
import { noteName } from '@gfargo/tsoundkit/instrument'
import type { Looper } from '@gfargo/tsoundkit/looper'
import { CannotSuspendError, suspendToShell } from '@gfargo/tsoundkit/terminal'
import type { SynthMachine } from '../machine.js'
import { arpText } from '../panel.js'
import { Controls } from './controls.js'
import Help from './help.js'
import Keyboard, { KEYBOARD_WIDTH } from './keyboard.js'
import Panel from './panel.js'
import { COLORS } from './theme.js'

/**
The smallest window the layout fits in.
*/
export const MIN_COLUMNS = 40
export const MIN_ROWS = 18

/**
How often the screen redraws while something plays, in milliseconds.
*/
const FRAME_MS = 60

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
  readonly notice?: string
  /**
  How long the start-up notice stays, in seconds. Any key clears it sooner.
  */
  readonly noticeSeconds?: number
}

/**
Redraws on every change the machine reports, and while anything plays,
a few times a second, for the playhead and the notes sounding.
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

export default function App({
  machine,
  onExport,
  syncText,
  notice,
  noticeSeconds = 10,
}: AppProps) {
  useMachine(machine)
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

  // The start-up notice is for the first moments only: it goes after a
  // while or at the first key.
  const [showNotice, setShowNotice] = useState(notice !== undefined)
  useEffect(() => {
    if (!showNotice) {
      return
    }

    const timer = setTimeout(() => {
      setShowNotice(false)
    }, noticeSeconds * 1000)
    return () => {
      clearTimeout(timer)
    }
  }, [showNotice, noticeSeconds])

  useInput((input, key) => {
    setShowNotice(false)
    controls.handleInput(input, key)
  })

  const width = columns > 0 ? columns : 80
  const height = rows > 0 ? rows : 24
  if (width < MIN_COLUMNS || height < MIN_ROWS) {
    return (
      <Box flexDirection="column">
        <Text bold>tSynth needs a bigger window</Text>
        <Text>
          It's {width}×{height}; make it at least {MIN_COLUMNS}×{MIN_ROWS}.
        </Text>
        <Text dimColor>The loop keeps playing. Ctrl+C quits.</Text>
      </Box>
    )
  }

  const inner = width - 2
  const { state } = machine
  const message = showNotice && notice !== undefined ? notice : machine.message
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
          keyRelease={keyRelease}
          syncText={syncText}
        />
      </Box>
      {showHelp ? (
        <Box flexDirection="column" flexGrow={1} overflow="hidden">
          <Help
            width={inner}
            height={height - 3}
            mode={keyRelease}
            syncText={syncText?.(inner)}
          />
        </Box>
      ) : (
        <Box flexDirection="column" flexGrow={1} overflow="hidden">
          <Box marginTop={gaps ? 1 : 0} flexShrink={0}>
            <Panel
              patch={state.patch}
              arp={state.arp}
              arpOn={state.arpOn}
              focus={machine.section}
              rowIndex={(section) => machine.rowIndex(section)}
              width={inner}
              height={panelHeight}
            />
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
        <Text wrap="truncate-end" color={COLORS.accent}>
          {message ?? ' '}
        </Text>
        <Text dimColor wrap="truncate-end">
          {footerText(showHelp, inner)}
        </Text>
      </Box>
    </Box>
  )
}

/**
One part of the header: its text, how it's drawn, and how soon it goes
when the window is too narrow for all of them (higher goes first; parts
with no `drop` always stay).
*/
export type HeaderPart = {
  readonly text: string
  readonly drop?: number
  readonly bold?: boolean
  readonly dim?: boolean
  readonly color?: string
}

const PART_GAP = '  '

/**
Where the loop is, in a few words.
*/
export const loopText = (looper: Looper): HeaderPart => {
  switch (looper.state) {
    case 'stopped': {
      return looper.hasLoop
        ? { text: `■ ${barsText(looper.bars)} loop` }
        : { text: '■ no loop', dim: true }
    }

    case 'armed': {
      return {
        text: '● REC on your first note',
        bold: true,
        color: COLORS.record,
      }
    }

    case 'first': {
      return {
        text: `● REC bar ${looper.recordedBars()}`,
        bold: true,
        color: COLORS.record,
      }
    }

    case 'playing':
    case 'overdub': {
      const { bar, beat } = looper.beatAt()
      const where = `${bar}.${beat} of ${barsText(looper.bars)}`
      return looper.state === 'playing'
        ? { text: `▶ ${where}`, bold: true, color: COLORS.playhead }
        : { text: `● ${where} overdub`, bold: true, color: COLORS.record }
    }
  }
}

const barsText = (bars: number): string =>
  `${bars} ${bars === 1 ? 'bar' : 'bars'}`

/**
The header's parts, in order.
*/
export const headerParts = (
  machine: SynthMachine,
  keyRelease: string,
  sync: string | undefined
): HeaderPart[] => {
  const { looper } = machine
  const layers = looper.layerCount
  const parts: Array<HeaderPart | false> = [
    // The name makes way for the rest last of all, as tPiano's does.
    { text: 'tSynth', bold: true, color: COLORS.brand, drop: 0 },
    { text: `${machine.patch.name}${machine.edited ? '*' : ''}`, bold: true },
    // Before the loop, whose words can run long, so it always shows.
    machine.muted && { text: 'muted', bold: true, color: COLORS.record },
    loopText(looper),
    layers > 1 && { text: `${layers} layers`, dim: true, drop: 3 },
    { text: `${Math.round(looper.tempo)} BPM` },
    looper.metronome && { text: 'click', color: COLORS.accent, drop: 2 },
    looper.quantize !== 'off' && {
      text: `snap ${looper.quantize}`,
      drop: 4,
    },
    sync !== undefined && { text: sync, dim: true, drop: 1 },
    keyRelease === 'estimated' && {
      text: 'releases estimated',
      dim: true,
      drop: 5,
    },
  ]
  return parts.filter((part) => part !== false)
}

/**
The parts that fit in `width` columns: the ones that go first are left
out, whole, until the rest fit.
*/
export const fitParts = (
  parts: readonly HeaderPart[],
  width: number
): HeaderPart[] => {
  let shown = [...parts]
  const length = (list: readonly HeaderPart[]) => {
    let total = PART_GAP.length * Math.max(0, list.length - 1)
    for (const part of list) {
      total += [...part.text].length
    }

    return total
  }

  while (length(shown) > width) {
    let worst: HeaderPart | undefined
    for (const part of shown) {
      if (part.drop !== undefined && part.drop >= (worst?.drop ?? 0)) {
        worst = part
      }
    }

    if (worst === undefined) {
      break
    }

    shown = shown.filter((part) => part !== worst)
  }

  return shown
}

function Header({
  machine,
  inner,
  keyRelease,
  syncText,
}: {
  readonly machine: SynthMachine
  readonly inner: number
  readonly keyRelease: string
  readonly syncText: ((room: number) => string) | undefined
}) {
  const sync = syncText?.(Math.max(12, inner / 3))
  const parts = fitParts(headerParts(machine, keyRelease, sync), inner)
  return (
    <Text wrap="truncate-end">
      {parts.map((part, index) => (
        <Text key={part.text}>
          {index === 0 ? '' : PART_GAP}
          <Text bold={part.bold} dimColor={part.dim} color={part.color}>
            {part.text}
          </Text>
        </Text>
      ))}
    </Text>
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
      {chord !== undefined && text.length + 4 + chord.length <= inner ? (
        <Text bold color={COLORS.held}>{`  ♪ ${chord}`}</Text>
      ) : null}
    </Text>
  )
}

/**
The keys line at the bottom.
*/
export const footerText = (showHelp: boolean, inner: number): string => {
  if (showHelp) {
    return 'PgUp PgDn turn pages  ? or Esc closes help'
  }

  const choices = [
    "A–' play  Tab ↑↓←→ sound  V patch  Q arp  Enter rec  Space play  ? help",
    "A–' play  Tab ↑↓←→ sound  Enter rec  Space play  ? help",
    'Enter rec  Space play  ? help',
  ]
  return choices.find((text) => text.length <= inner) ?? choices.at(-1)!
}
