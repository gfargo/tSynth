import test from 'ava'
import { render } from 'ink-testing-library'
import React from 'react'
import App, {
  fitParts,
  footerText,
  headerParts,
  loopText,
  playParts,
} from '../ui/app.js'
import { makeMachine } from './helpers.js'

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
  const parts = headerParts(machine, 'estimated', 'Sync: following tpiano')
  const all = parts.map((part) => part.text)
  t.true(all.includes('releases estimated'))
  const narrow = fitParts(parts, 40).map((part) => part.text)
  t.deepEqual(narrow.slice(0, 2), ['tSynth', 'Warm Pad'])
  t.false(narrow.includes('releases estimated'))
  t.true(narrow.join('  ').length <= 40)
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
  t.false(
    headerParts(machine, 'native', undefined).some(
      (part) => part.text === 'muted'
    )
  )
  machine.toggleMute()
  for (const width of [38, 78]) {
    const narrow = fitParts(
      headerParts(machine, 'estimated', 'Sync: following tpiano'),
      width
    ).map((part) => part.text)
    t.true(narrow.includes('muted'), String(width))
    t.true(narrow.join('  ').length <= width)
  }

  // Waiting to record, the loop's words run past a narrow window, but
  // muted comes before them.
  machine.record()
  const armed = fitParts(headerParts(machine, 'native', undefined), 38)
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
  const app = render(<App machine={machine} />)
  await delay(20)
  app.stdin.write('?')
  await delay(20)
  const frame = strip(app.lastFrame())
  t.regex(frame, /Ctrl\+Y\s+bring back what was taken back/v)
  t.true(frame.indexOf('Ctrl+Y') > frame.indexOf('take back the last layer'))
  app.unmount()
  machine.dispose()
})
