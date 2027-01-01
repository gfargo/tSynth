import test from 'ava'
import { PATCHES } from '@gfargo/tsoundkit/patches'
import { inkKey, keyPress } from '@gfargo/tsoundkit/testing'
import { Controls } from '../ui/controls.js'
import { FakeClock, makeMachine } from './helpers.js'

const setup = (onExport?: () => string | Promise<string>) => {
  const clock = new FakeClock()
  const made = makeMachine(undefined, { confirm: clock.options })
  const controls = new Controls({ machine: made.machine, onExport })
  // Typed as a person types, a moment apart, so no two presses look like a
  // held key's auto-repeat.
  const type = (...inputs: string[]) => {
    for (const input of inputs) {
      controls.handleInput(input, inkKey())
      clock.tick(200)
    }
  }

  return { ...made, controls, type, clock }
}

test('Shift and a number keeps the patch; the number plays it', (t) => {
  const { machine, type } = setup()
  type('!', '!')
  t.is(machine.state.slots[0]?.name, 'Warm Pad')
  // From a kept patch, V starts at the first factory one.
  type('v')
  t.is(machine.patch.name, PATCHES[0]!.name)
  type('1')
  t.is(machine.patch.name, 'Warm Pad')
})

test('another key between the two presses keeps nothing', (t) => {
  const { machine, type } = setup()
  type('@', 'x', '@')
  t.is(machine.state.slots[1], undefined)
})

test('a note key or an arrow between the two presses forgets the question too', (t) => {
  const { machine, controls, type } = setup()
  type('@')
  t.regex(machine.message ?? '', /again to keep/v)
  type('a')
  t.is(machine.message, undefined)
  type('@')
  t.is(machine.state.slots[1], undefined)
  controls.handle(keyPress('', { type: 'press', name: 'up' }))
  type('@')
  t.is(machine.state.slots[1], undefined)
})

test('the question lapses after a few seconds', (t) => {
  const { machine, output, type, clock } = setup()
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  type('\\')
  t.regex(machine.message ?? '', /Press \\ again/v)
  clock.tick(3000)
  t.is(machine.message, undefined)
  type('\\')
  t.true(machine.looper.hasLoop)
})

test('a held \\ repeating in a plain terminal never clears', (t) => {
  const { machine, output, controls, clock } = setup()
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  for (let index = 0; index < 10; index++) {
    controls.handleInput('\\', inkKey())
    clock.tick(30)
  }

  clock.tick(500)
  t.true(machine.looper.hasLoop)
})

test('Shift steps back through chords and patches', (t) => {
  const { machine, type } = setup()
  type('C')
  t.is(machine.state.chord, 'oct')
  type('V')
  t.is(machine.patch.name, PATCHES[0]!.name)
})

test('a note key holds its note until it is let go', (t) => {
  const { machine, controls } = setup()
  controls.handle(keyPress('a', { type: 'press', shift: true }))
  t.deepEqual(machine.heldNotes, [60])
  controls.handle(keyPress('a', { type: 'repeat' }))
  t.deepEqual(machine.heldNotes, [60])
  controls.handle(keyPress('a', { type: 'release' }))
  t.deepEqual(machine.heldNotes, [])
  controls.dispose()
})

test('a held key repeats only the tempo and the arrows', (t) => {
  const { machine, controls } = setup()
  controls.handle(keyPress('=', { type: 'press' }))
  controls.handle(keyPress('=', { type: 'repeat' }))
  t.is(machine.looper.tempo, 98)
  controls.handle(keyPress('x', { type: 'press' }))
  controls.handle(keyPress('x', { type: 'repeat' }))
  t.is(machine.state.octave, 5)
})

test('export says what it wrote, or why it could not', async (t) => {
  const { machine, type } = setup(async () => 'Wrote loop.wav and loop.mid')
  type('9')
  t.is(machine.message, 'Exporting…')
  await Promise.resolve()
  await Promise.resolve()
  t.is(machine.message, 'Wrote loop.wav and loop.mid')
  const failing = setup(() => {
    throw new Error('no loop yet')
  })
  failing.type('9')
  t.is(failing.machine.message, "Couldn't export: no loop yet")
})

test('the help takes the keys until it closes', (t) => {
  const { machine, controls, type } = setup()
  type('?')
  t.true(controls.getState().showHelp)
  type('x', 'a')
  t.is(machine.state.octave, 4)
  t.deepEqual(machine.heldNotes, [])
  type('?')
  t.false(controls.getState().showHelp)
})

test('[ and ] move the octave, as Z and X do', (t) => {
  const { machine, controls, type } = setup()
  type(']')
  t.is(machine.state.octave, 5)
  type('[', '[')
  t.is(machine.state.octave, 3)
  type('x', 'z', ']')
  t.is(machine.state.octave, 4)
  // Shift+[ and Shift+] are left free.
  type('{', '}')
  t.is(machine.state.octave, 4)
  // Held, they move once, as Z and X do.
  controls.handle(keyPress(']', { type: 'press' }))
  controls.handle(keyPress(']', { type: 'repeat' }))
  t.is(machine.state.octave, 5)
})

test('M mutes and unmutes, with or without Shift', (t) => {
  const { machine, type } = setup()
  type('m')
  t.true(machine.muted)
  type('M')
  t.false(machine.muted)
  type('?', 'm')
  t.false(machine.muted)
  machine.dispose()
})

test('Ctrl+Y brings back what Backspace took back', (t) => {
  const { machine, output, controls } = setup()
  machine.record()
  output.advance(0.1)
  machine.keyDown('a')
  output.advance(0.2)
  machine.keyUp('a')
  output.advance(1)
  machine.record()
  controls.handleInput('', inkKey({ backspace: true }))
  t.is(machine.message, 'Took back the last note')
  t.is(machine.looper.kept(), undefined)
  controls.handleInput('y', inkKey({ ctrl: true }))
  t.is(machine.message, 'Brought back C4')
  t.deepEqual(
    machine.looper
      .kept()
      ?.layers.flat()
      .map((note) => note.midi),
    [60]
  )
  // A plain Y still plays its note.
  controls.handleInput('y', inkKey())
  t.deepEqual(machine.heldNotes, [68])
  machine.dispose()
})

test('* snaps the loop to the grid; 8 alone picks the grid', (t) => {
  const { machine, output, type } = setup()
  machine.record()
  output.advance(0.1)
  machine.keyDown('a')
  output.advance(0.2)
  machine.keyUp('a')
  output.advance(1)
  machine.record()
  type('*')
  t.is(machine.message, 'Pick a grid with 8 first, then * snaps the loop to it')
  type('8')
  t.is(machine.looper.quantize, '1/4')
  type('*')
  t.regex(machine.message ?? '', /^Snapped 1 note to 1\/4/v)
  machine.dispose()
})

test('& makes the loop twice as long, while notes are edited too', (t) => {
  const { machine, output, type } = setup()
  type('&')
  t.is(machine.message, 'There is no loop to double')
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  machine.record()
  const { bars } = machine.looper
  type('&')
  t.is(machine.looper.bars, bars * 2)
  t.regex(machine.message ?? '', /second half a copy · Backspace takes it/v)
  machine.takeBackNote()
  t.is(machine.looper.bars, bars)
  t.regex(machine.message ?? '', /again$/v)
  machine.bringBack()
  t.is(machine.looper.bars, bars * 2)
  machine.pressButton('undo')
  t.is(machine.looper.bars, bars)
  type('7')
  t.true(machine.editor.active)
  type('&')
  t.true(machine.editor.active)
  t.is(machine.looper.bars, bars * 2)
  t.is(machine.looper.notes().length, 2)
})
