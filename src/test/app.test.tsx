import test from 'ava'
import { render } from 'ink-testing-library'
import React from 'react'
import { fitHeader as fitParts } from '@gfargo/tsoundkit/header'
import type { LoopGrid } from '@gfargo/tsoundkit/looper'
import type { SynthMachine } from '../machine.js'
import App, {
  footerText,
  headerParts,
  type HeaderPart,
  loopText,
  loopWait,
  playParts,
} from '../ui/app.js'
import { renderSized } from './app-helpers.js'
import { type FakeOutput, makeMachine, RATE } from './helpers.js'

/**
The frame's text without its colours and styles.
*/
const strip = (text = '') =>
  text
    .split(String.fromCodePoint(27))
    .map((part, index) =>
      index === 0 ? part : part.slice(part.indexOf('m') + 1)
    )
    .join('')

const delay = async (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

test('the screen shows the patch, the tempo, the panel and the keys', (t) => {
  const { machine } = makeMachine()
  const app = render(<App machine={machine} />)
  const frame = strip(app.lastFrame())
  t.regex(frame, /tSynth/v)
  t.regex(frame, /Warm Pad/v)
  t.regex(frame, /96 BPM/v)
  t.regex(frame, /oscillators/iv)
  t.regex(frame, /keys C4–F5/v)
  t.regex(frame, /Enter rec/v)
  app.unmount()
  machine.dispose()
})

test('keys typed reach the machine', async (t) => {
  const { machine } = makeMachine()
  const app = render(<App machine={machine} />)
  await delay(20)
  app.stdin.write('=')
  await delay(20)
  t.is(machine.looper.tempo, 97)
  app.stdin.write('x')
  await delay(20)
  t.is(machine.state.octave, 5)
  app.stdin.write(']')
  await delay(20)
  t.is(machine.state.octave, 6)
  t.regex(strip(app.lastFrame()), /Keys play from C6/v)
  app.stdin.write('[')
  await delay(20)
  t.is(machine.state.octave, 5)
  app.stdin.write('q')
  await delay(20)
  t.true(machine.state.arpOn)
  app.stdin.write('?')
  await delay(20)
  t.regex(strip(app.lastFrame()), /arpeggiator on \/ off/iv)
  app.stdin.write('x')
  await delay(20)
  // The help is open: other keys wait.
  t.is(machine.state.octave, 5)
  app.stdin.write('\u{1B}')
  await delay(60)
  t.notRegex(strip(app.lastFrame()), /arpeggiator on \/ off/iv)
  app.unmount()
  machine.dispose()
})

test('Tab and the arrows pick and turn a setting', async (t) => {
  const { machine } = makeMachine()
  const app = render(<App machine={machine} />)
  await delay(20)
  const { section } = machine
  app.stdin.write('\t')
  await delay(20)
  t.not(machine.section, section)
  const before = machine.patch
  app.stdin.write('\u{1B}[C')
  await delay(20)
  t.not(machine.patch, before)
  t.regex(strip(app.lastFrame()), /Warm Pad\*/v)
  app.unmount()
  machine.dispose()
})

test('the loop reads in a few words', (t) => {
  const { machine, output } = makeMachine()
  t.is(loopText(machine.looper).text, '■ no loop')
  machine.record()
  t.is(loopText(machine.looper).text, '● REC on your first note')
  machine.keyDown('a')
  t.regex(loopText(machine.looper).text, /^● REC bar 1/v)
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  t.regex(loopText(machine.looper).text, /overdub$/v)
  machine.record()
  t.regex(loopText(machine.looper).text, /^▶ 1\.\d of 1 bar$/v)
  machine.playStop()
  t.is(loopText(machine.looper).text, '■ 1 bar loop')
  machine.dispose()
})

test('the header leaves out the least needed parts first', (t) => {
  const { machine } = makeMachine()
  machine.toggleClick()
  const parts = headerParts(machine, { sync: 'sync: following tpiano' })
  const all = new Set(parts.map((part) => part.text))
  t.true(all.has('click off'))
  t.false(all.has('releases estimated'))
  const narrow = fitParts(parts, 40).map((part) => part.text)
  t.deepEqual(narrow.slice(0, 2), ['tSynth', 'Warm Pad'])
  t.false(narrow.includes('click off'))
  t.true(narrow.join('  ').length <= 40)
  machine.dispose()
})

test('the header shows only what is unusual', (t) => {
  const { machine } = makeMachine()
  const texts = (context = {}) =>
    headerParts(machine, context).map((part) => part.text)
  // The click on, a working player and no tFx are usual.
  t.deepEqual(texts({ sound: { player: 'sox' } }), [
    'tSynth',
    'Warm Pad',
    '■ no loop',
    '96 BPM',
  ])
  t.true(texts({ sound: { noPlayer: true } }).includes('sound: no player'))
  t.true(texts({ sound: { off: true } }).includes('sound: off'))
  t.true(texts({ sound: { failed: true } }).includes('sound: failed'))
  machine.dispose()
})

test('a player that stopped working shows as a problem, down to the narrowest header', (t) => {
  const { machine } = makeMachine()
  const parts = headerParts(machine, {
    sync: 'sync: following tpiano',
    sound: { failed: true },
  })
  const failed = parts.find((part) => part.text === 'sound: failed')
  t.true(failed?.problem)
  for (const width of [38, 60]) {
    t.true(
      fitParts(parts, width).some((part) => part.problem === true),
      String(width)
    )
  }

  machine.dispose()
})

test('the sync part says "following" when the header has room for it', (t) => {
  const { machine } = makeMachine()
  const parts = headerParts(machine, { sync: 'sync: following tpiano' })
  t.true(
    fitParts(parts, 200).some((part) => part.text === 'sync: following tpiano')
  )
  machine.dispose()
})

test('a problem with the sound stays in the narrowest header', (t) => {
  const { machine } = makeMachine()
  machine.record()
  const parts = headerParts(machine, {
    sync: 'sync: following tpiano',
    sound: { noPlayer: true },
  })
  for (const width of [38, 60]) {
    const shown = fitParts(parts, width)
    t.true(
      shown.some((part) => part.problem === true),
      String(width)
    )
  }

  machine.dispose()
})

test('a long patch name is cut before the tempo is', (t) => {
  const { machine } = makeMachine()
  machine.nudge(0)
  const { state } = machine
  Object.assign(state.patch, { name: 'A Very Long Patch Name Indeed' })
  const shown = fitParts(headerParts(machine), 38)
  const text = shown.map((part) => part.text).join('  ')
  t.regex(text, /96 BPM/v)
  t.regex(text, /A Very Lo…/v)
  machine.dispose()
})

test('the play line says what a key plays', (t) => {
  const { machine } = makeMachine()
  t.deepEqual(playParts(machine), ['keys C4–F5', 'one note a key', 'arp off'])
  machine.nextChord(2)
  machine.toggleArp()
  t.deepEqual(playParts(machine).slice(1), [
    'chord min',
    'arp up 1/16 gate 50%',
  ])
  machine.dispose()
})

test('the footer fits the window', (t) => {
  for (const width of [38, 60, 80, 120]) {
    t.true(footerText(false, width).length <= Math.max(width, 30))
  }

  t.regex(footerText(true, 80), /Esc closes help/v)
})

test('the header says muted, even in the smallest window', async (t) => {
  const { machine } = makeMachine()
  t.false(headerParts(machine).some((part) => part.text === 'muted'))
  machine.toggleMute()
  for (const width of [38, 78]) {
    const narrow = fitParts(
      headerParts(machine, { sync: 'sync: following tpiano' }),
      width
    ).map((part) => part.text)
    t.true(narrow.includes('muted'), String(width))
    t.true(narrow.join('  ').length <= width)
  }

  // Waiting to record, the loop's words run past a narrow window, but
  // muted comes before them.
  machine.record()
  const armed = fitParts(headerParts(machine), 38)
  t.true(
    armed
      .map((part) => part.text)
      .join('  ')
      .slice(0, 38)
      .includes('muted')
  )
  machine.record()

  const app = render(<App machine={machine} />)
  await delay(20)
  t.regex(strip(app.lastFrame()).split('\n', 1)[0] ?? '', /muted/v)
  app.stdin.write('m')
  await delay(20)
  t.false(machine.muted)
  t.notRegex(strip(app.lastFrame()).split('\n', 1)[0] ?? '', /muted/v)
  app.unmount()
  machine.dispose()
})

test('the help lists Ctrl+Y below the take-back keys', async (t) => {
  const { machine } = makeMachine()
  const app = renderSized(<App machine={machine} />, 100, 40)
  await delay(20)
  app.stdin.write('?')
  await delay(20)
  const frame = app.frame()
  t.regex(frame, /Ctrl\+Y\s+bring back what was taken\s+back, or a patch/v)
  t.true(frame.indexOf('Ctrl+Y') > frame.indexOf('take back the last layer'))
  app.unmount()
  machine.dispose()
})

/**
At 96 BPM, a beat is 5000 frames and a bar 20 000.
*/
const BEAT = (RATE * 60) / 96
const BAR = 4 * BEAT

/**
A shared beat grid at the looper's 96 BPM, its bars every 20 000 frames
from frame 0, as `--sync` gives the looper.
*/
const fakeGrid: LoopGrid = {
  beatsPerBar: 4,
  barAfter: (frame, lead) => Math.ceil((frame + lead * RATE) / BAR) * BAR,
  nearest(frame, unit) {
    const length = unit === 'bar' ? BAR : BEAT
    return Math.round(frame / length) * length
  },
}

/**
Record a one-bar loop and stop it, then move on to `frame`.
*/
const loopThenWait = (
  machine: SynthMachine,
  output: FakeOutput,
  frame: number
): void => {
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  machine.record()
  machine.playStop()
  output.advance((frame - machine.engine.frame) / RATE)
}

const loopWords = (machine: SynthMachine): string =>
  loopText(machine.looper, { wait: loopWait(machine) }).text

test('in sync, Space counts down the beats to the shared bar', (t) => {
  const { machine, output } = makeMachine()
  loopThenWait(machine, output, BAR + 100)
  machine.looper.grid = fakeGrid
  machine.playStop()
  // The next bar is at frame 40 000, 3.98 beats away.
  t.is(machine.looper.frameAt(0), 2 * BAR)
  t.is(loopWords(machine), '▶ starts on the next bar, in 4 beats')
  output.advance(BEAT / RATE)
  t.is(loopWords(machine), '▶ starts on the next bar, in 3 beats')
  output.advance((2 * BAR - 100 - machine.engine.frame) / RATE)
  t.is(loopWords(machine), '▶ starts on the next bar, in 1 beat')
  t.like(loopText(machine.looper, { wait: loopWait(machine), room: 10 }), {
    text: '▶ in 1',
    color: 'wait',
  })
  // From the downbeat on, where the loop is, as before.
  output.advance(100 / RATE)
  t.is(loopWait(machine), undefined)
  t.is(loopWords(machine), '▶ 1.1 of 1 bar')
  machine.dispose()
})

test('in sync, Enter over a loop counts down to the overdub', (t) => {
  const { machine, output } = makeMachine()
  loopThenWait(machine, output, BAR + 100)
  machine.looper.grid = fakeGrid
  machine.record()
  t.is(loopWords(machine), '● overdub starts on the next bar, in 4 beats')
  output.advance((2 * BAR - machine.engine.frame) / RATE)
  t.regex(loopWords(machine), /^● 1\.1 of 1 bar overdub$/v)
  machine.dispose()
})

test('in sync, the count-in to record reads as before', (t) => {
  const { machine, output } = makeMachine()
  output.advance((BAR + 100) / RATE)
  machine.looper.grid = fakeGrid
  machine.record()
  t.is(loopWait(machine), undefined)
  t.is(loopWords(machine), '● REC on your first note')
  machine.dispose()
})

test('on its own beat, Space never shows a wait', (t) => {
  const { machine, output } = makeMachine()
  loopThenWait(machine, output, BAR + 100)
  machine.playStop()
  // The loop starts 10 ms on: not heard yet, but no wait to show.
  t.true(machine.looper.tickAt(machine.looper.heard) < 0)
  t.is(loopWait(machine), undefined)
  t.regex(loopWords(machine), /^▶ \d\.\d of 1 bar$/v)
  t.false(
    headerParts(machine, {}, 80).some((part) => part.text.includes('in 1'))
  )
  machine.dispose()
})

test('the countdown fits in what the rest of the header leaves', (t) => {
  const { machine, output } = makeMachine()
  loopThenWait(machine, output, BAR + 100)
  machine.looper.grid = fakeGrid
  machine.playStop()
  const sync = 'sync: following tdrums'
  const counts = (parts: readonly HeaderPart[]) =>
    parts.some((part) => /^▶ .*\bin 4\b/v.test(part.text))
  for (const width of [38, 60, 78, 120]) {
    const parts = headerParts(machine, { sync }, width)
    // Down to "▶ in 4" in a narrow window, and it stays.
    t.true(counts(fitParts(parts, width)), String(width))
  }

  for (const width of [78, 120]) {
    const parts = headerParts(machine, { sync }, width)
    // Where the rest fit, nothing else makes way for it.
    t.deepEqual(fitParts(parts, width), parts, String(width))
    t.true(parts.map((part) => part.text).join('  ').length <= width)
  }

  t.true(
    headerParts(machine, { sync }, 78).some(
      (part) => part.text === '▶ starts in 4 beats'
    )
  )

  machine.dispose()
})

test('the screen counts down as the beats go by', async (t) => {
  const { machine, output } = makeMachine()
  loopThenWait(machine, output, BAR + 100)
  machine.looper.grid = fakeGrid
  machine.playStop()
  const app = render(<App machine={machine} />)
  await delay(20)
  const header = () => strip(app.lastFrame()).split('\n', 1)[0] ?? ''
  // The screen redraws on its own timer: look until it has.
  const eventually = async (pattern: RegExp) => {
    for (let tries = 0; tries < 100 && !pattern.test(header()); tries++) {
      // eslint-disable-next-line no-await-in-loop
      await delay(20)
    }
  }

  t.regex(header(), /▶ starts on the next bar, in 4 beats/v)
  output.advance(BEAT / RATE)
  await eventually(/in 3 beats/v)
  t.regex(header(), /▶ starts on the next bar, in 3 beats/v)
  output.advance((2 * BAR - machine.engine.frame) / RATE)
  await eventually(/▶ 1\.1 of 1 bar/v)
  t.regex(header(), /▶ 1\.1 of 1 bar/v)
  t.notRegex(header(), /starts/v)
  app.unmount()
  machine.dispose()
})
