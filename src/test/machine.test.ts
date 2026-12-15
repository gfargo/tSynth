import test from 'ava'
import { PATCHES } from '@gfargo/tsoundkit/patches'
import { defaultState } from '../state.js'
import { makeMachine } from './helpers.js'

test('a note key plays its note in the octave picked', (t) => {
  const { machine, engine, output } = makeMachine()
  t.true(machine.keyDown('a'))
  output.advance(0.01)
  t.deepEqual(engine.synth.held, [60])
  t.deepEqual(machine.heldNotes, [60])
  machine.keyUp('a')
  output.advance(0.01)
  t.deepEqual(engine.synth.held, [])
  t.false(machine.keyDown('m'))
})

test('the octave keys move the keys and stop at the ends', (t) => {
  const { machine, saved } = makeMachine()
  machine.octave(1)
  t.is(machine.state.octave, 5)
  t.is(machine.message, 'Keys play from C5')
  t.is(saved.at(-1)?.octave, 5)
  for (let index = 0; index < 10; index++) {
    machine.octave(-1)
  }

  t.is(machine.state.octave, 1)
  t.is(machine.message, 'The keys are as low as they go')
})

test('a chord shape plays a chord from each key', (t) => {
  const { machine, engine, output } = makeMachine()
  machine.nextChord(1)
  t.is(machine.state.chord, 'maj')
  machine.keyDown('a')
  output.advance(0.01)
  t.deepEqual(engine.synth.held, [60, 64, 67])
  t.is(machine.chord, 'C major')
  machine.nextChord(-1)
  t.is(machine.state.chord, undefined)
  t.is(machine.message, 'Chords off: one note a key')
  machine.dispose()
})

test('keys held when the arpeggiator comes on carry over to it', (t) => {
  const { machine, engine, output } = makeMachine()
  machine.keyDown('a')
  machine.keyDown('d')
  machine.toggleArp()
  t.true(engine.arpeggiating)
  t.true(machine.state.arpOn)
  t.deepEqual(
    [...engine.arp.notes].toSorted((a, b) => a - b),
    [60, 64]
  )
  output.advance(1)
  machine.toggleArp()
  t.false(engine.arpeggiating)
  output.advance(0.01)
  t.deepEqual(engine.synth.held, [60, 64])
})

test('hold keeps the arpeggio going after the keys come up', (t) => {
  const { machine, engine } = makeMachine()
  machine.toggleArp()
  machine.toggleHold()
  t.true(machine.arp.hold)
  machine.keyDown('a')
  machine.keyUp('a')
  t.deepEqual([...engine.arp.notes], [60])
})

test('the panel moves between sections and rows and turns settings', (t) => {
  const { machine } = makeMachine()
  const before = machine.patch
  machine.nudge(1)
  t.not(machine.patch, before)
  t.true(machine.edited)
  machine.nextSection(-1)
  t.is(machine.section, 'arp')
  machine.moveRow(1)
  t.is(machine.row.key, 'rate')
  machine.nudge(1)
  t.not(machine.arp.rate, defaultState().arp.rate)
})

test('the patch keys step through the factory patches', (t) => {
  const { machine } = makeMachine()
  machine.nextPatch(1)
  t.is(machine.patch.name, PATCHES[2]!.name)
  t.false(machine.edited)
  machine.nextPatch(-3)
  t.is(machine.patch.name, PATCHES.at(-1)!.name)
})

test('Shift and a number keeps the patch on the second press', (t) => {
  const { machine } = makeMachine()
  machine.loadSlot(0)
  t.regex(machine.message ?? '', /Slot 1 is empty/v)
  machine.keepInSlot(0)
  t.is(machine.state.slots[0], undefined)
  machine.keepInSlot(0)
  t.is(machine.state.slots[0]?.name, machine.patch.name)
  machine.nextPatch(1)
  machine.loadSlot(0)
  t.is(machine.patch.name, PATCHES[1]!.name)
  t.deepEqual(machine.state.source, { kind: 'slot', index: 0 })
})

test('another key between the two presses keeps nothing', (t) => {
  const { machine } = makeMachine()
  machine.keepInSlot(1)
  machine.otherKey()
  machine.keepInSlot(1)
  t.is(machine.state.slots[1], undefined)
})

test('a loop records from the first note and keeps layering', (t) => {
  const { machine, output } = makeMachine()
  machine.record()
  t.is(machine.looper.state, 'armed')
  output.advance(0.1)
  machine.keyDown('a')
  t.is(machine.looper.state, 'first')
  output.advance(0.3)
  machine.keyUp('a')
  output.advance(1.5)
  machine.record()
  t.is(machine.looper.state, 'overdub')
  output.advance(0.1)
  machine.keyDown('g')
  output.advance(0.2)
  machine.keyUp('g')
  machine.record()
  t.is(machine.looper.state, 'playing')
  const kept = machine.looper.kept()
  t.truthy(kept)
  t.deepEqual(
    kept!.layers
      .flat()
      .map((note) => note.midi)
      .toSorted((a, b) => a - b),
    [60, 67]
  )
  machine.dispose()
})

test('the arpeggiator plays into the loop while it records', (t) => {
  const { machine, output } = makeMachine()
  machine.toggleArp()
  machine.record()
  machine.keyDown('a')
  output.advance(1)
  machine.keyUp('a')
  machine.record()
  const kept = machine.looper.kept()
  t.truthy(kept)
  t.true(kept!.layers.flat().length >= 6)
  t.true(kept!.layers.flat().every((note) => note.midi === 60))
  machine.dispose()
})

test('clearing the loop asks first', (t) => {
  const { machine, output } = makeMachine()
  machine.clear()
  t.is(machine.message, 'There is no loop to clear')
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  machine.clear()
  t.true(machine.looper.hasLoop)
  machine.clear()
  t.false(machine.looper.hasLoop)
  t.is(machine.message, 'Cleared the loop')
  machine.dispose()
})

test('Esc lets go of every note and stops the loop', (t) => {
  const { machine, engine, output } = makeMachine()
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  machine.keyDown('s')
  machine.silence()
  output.advance(0.01)
  t.false(machine.looper.running)
  t.deepEqual(machine.heldNotes, [])
  t.deepEqual(engine.synth.held, [])
  t.true(machine.looper.hasLoop)
  machine.dispose()
})

test('the loop opened from last time plays its notes', (t) => {
  const first = makeMachine()
  first.machine.record()
  // Near the count-in's first click, so the loop starts on it.
  first.output.advance(0.1)
  first.machine.keyDown('a')
  first.output.advance(0.5)
  first.machine.keyUp('a')
  first.machine.record()
  const loop = first.machine.looper.kept()!
  first.machine.dispose()
  const { machine, engine, output } = makeMachine(defaultState(), { loop })
  t.is(machine.looper.state, 'stopped')
  t.true(loop.layers[0]![0]!.tick < 20)
  machine.playStop()
  output.advance(0.25)
  t.deepEqual(engine.synth.held, [60])
  machine.dispose()
})
