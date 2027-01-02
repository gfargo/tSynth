import { KEY_RELEASE_TEXT } from '@gfargo/tsoundkit/ink'
import test from 'ava'
import React from 'react'
import { delay, eventually } from '@gfargo/tsoundkit/testing'
import { renderSized } from '@gfargo/tsoundkit/testing/ink'
import App from '../ui/app.js'
import { makeMachine } from './helpers.js'

/*
The whole screen at the sizes the review checked: 80x24, 60 columns, the
smallest it draws in, and a big window. The tests run with NO_COLOR set
(see package.json), and frames are read without styles.
*/

const PAGE_DOWN = '\u{1B}[6~'
const DOWN = '\u{1B}[B'
const ESC = '\u{1B}'

for (const [columns, rows] of [
  [80, 24],
  [60, 24],
  [40, 18],
  [120, 40],
] as const) {
  test(`${columns}x${rows}: the screen draws every line inside the window`, async (t) => {
    const { machine } = makeMachine()
    const app = renderSized(<App machine={machine} />, columns, rows)
    await delay(20)
    const lines = app.frame().split('\n')
    t.true(lines.length <= rows)
    for (const line of lines) {
      t.true([...line].length <= columns, line)
    }

    t.regex(lines[0] ?? '', /^ tSynth {2}Warm Pad {2}■ no loop {2}96 BPM$/v)
    app.unmount()
    machine.dispose()
  })
}

test('the help turns its pages with ↓ and Page Down, and nothing behind it acts', async (t) => {
  const { machine } = makeMachine()
  const app = renderSized(<App machine={machine} />, 60, 20)
  await delay(20)
  app.stdin.write('?')
  await delay(20)
  const first = app.frame()
  t.regex(first, /1\/\d/v)
  t.regex(first, /PgUp PgDn turn pages {2}\? or Esc closes help/v)
  app.stdin.write(DOWN)
  await delay(20)
  t.regex(app.frame(), /2\/\d/v)
  t.is(machine.rowIndex(), 0)
  app.stdin.write(PAGE_DOWN)
  await delay(20)
  // A note key and the octave key do nothing behind the help.
  app.stdin.write('a')
  app.stdin.write('x')
  await delay(20)
  t.deepEqual(machine.heldNotes, [])
  t.is(machine.state.octave, 4)
  app.stdin.write(ESC)
  await delay(40)
  t.notRegex(app.frame(), /turn pages/v)
  app.unmount()
  machine.dispose()
})

test('a help of one page names no page keys', async (t) => {
  const { machine } = makeMachine()
  const app = renderSized(<App machine={machine} />, 160, 50)
  await delay(20)
  app.stdin.write('?')
  await delay(20)
  const frame = app.frame()
  t.regex(frame, /\? or Esc closes help/v)
  t.notRegex(frame, /PgUp/v)
  app.unmount()
  machine.dispose()
})

test('the too-small screen says the loop plays on only while it does, and keys wait', async (t) => {
  const { machine, output } = makeMachine()
  const app = renderSized(<App machine={machine} />, 39, 18)
  await delay(20)
  t.regex(app.frame(), /tSynth needs a bigger window/v)
  t.notRegex(app.frame(), /keeps playing/v)
  app.stdin.write('x')
  app.stdin.write('=')
  await delay(20)
  t.is(machine.state.octave, 4)
  t.is(machine.looper.tempo, 96)
  app.unmount()
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  const playing = renderSized(<App machine={machine} />, 39, 18)
  await delay(20)
  t.regex(playing.frame(), /The loop keeps playing/v)
  // Esc still silences.
  playing.stdin.write(ESC)
  await delay(40)
  t.false(machine.looper.running)
  playing.unmount()
  machine.dispose()
})

test('"releases estimated" is said once, not kept in the header', async (t) => {
  const { machine } = makeMachine()
  const app = renderSized(<App machine={machine} />, 80, 24)
  t.teardown(() => {
    app.unmount()
    machine.dispose()
  })
  await delay(20)
  // A plain terminal: a key with no release reported.
  app.stdin.write('a')
  t.true(
    await eventually(() => app.frame().includes('Key releases: estimated'))
  )
  const frame = app.frame()
  t.notRegex(frame.split('\n', 1)[0] ?? '', /releases/v)
  t.false(
    machine.messages.notice(KEY_RELEASE_TEXT.estimated, { once: 'releases' })
  )
})

test('a problem shows with "!" and is listed again in the help', async (t) => {
  const { machine } = makeMachine()
  machine.problem('No sound player: install SoX', 'sound')
  const app = renderSized(<App machine={machine} />, 80, 24)
  await delay(20)
  t.regex(app.frame(), /! No sound player: install SoX/v)
  app.stdin.write('a')
  await delay(20)
  t.regex(app.frame(), /! No sound player: install SoX/v)
  app.stdin.write('?')
  await delay(20)
  for (let page = 0; page < 3; page++) {
    app.stdin.write(PAGE_DOWN)
    // eslint-disable-next-line no-await-in-loop
    await delay(20)
  }

  t.regex(app.frame(), /! No sound player: install SoX/v)
  app.unmount()
  machine.dispose()
})

for (const [columns, rows] of [
  [80, 24],
  [40, 18],
] as const) {
  test(`${columns}x${rows}: 7 edits the loop's notes on a roll in the panel's place`, async (t) => {
    const { machine, output } = makeMachine()
    for (const key of ['a', 'd', 'g']) {
      machine.keyDown(key)
      output.advance(0.3)
      machine.keyUp(key)
      output.advance(0.3)
    }

    machine.capture()
    machine.playStop()
    const app = renderSized(<App machine={machine} />, columns, rows)
    await delay(20)
    app.stdin.write('\u{5}')
    await delay(20)
    t.true(machine.editor.active)
    const frame = app.frame()
    t.log(frame)
    t.true(frame.split('\n').length <= rows)
    t.regex(frame, /Note 1 of 3: C4/v)
    t.regex(frame, /E4/v)
    // An arrow picks rather than turning the panel's setting, U undoes
    // rather than playing, and Delete takes out the note picked.
    const { patch } = machine
    app.stdin.write('\u{1B}[C')
    await delay(20)
    t.is(machine.editor.picked?.midi, 64)
    app.stdin.write('\u{1B}[A')
    await delay(20)
    t.deepEqual(
      machine.looper.notes().map(({ midi }) => midi),
      [60, 65, 67]
    )
    app.stdin.write('u')
    await delay(20)
    t.is(machine.editor.picked?.midi, 64)
    // Ctrl+Y and a controller's Undo work on the edits too.
    app.stdin.write('\u{19}')
    await delay(20)
    t.is(machine.editor.picked?.midi, 65)
    machine.pressButton('undo')
    await delay(20)
    t.is(machine.editor.picked?.midi, 64)
    app.stdin.write('\u{1B}[3~')
    await delay(20)
    t.is(machine.looper.notes().length, 2)
    t.is(machine.patch, patch)
    t.deepEqual(machine.heldNotes, [])
    app.stdin.write(ESC)
    await delay(60)
    t.false(machine.editor.active)
    machine.takeBackNote()
    t.is(machine.looper.notes().length, 3)
    app.unmount()
    machine.dispose()
  })
}
