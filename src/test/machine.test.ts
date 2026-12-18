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
  machine.keepInSlot(0, 'press')
  t.is(machine.state.slots[0], undefined)
  machine.keepInSlot(0, 'press')
  t.is(machine.state.slots[0]?.name, machine.patch.name)
  machine.nextPatch(1)
  machine.loadSlot(0)
  t.is(machine.patch.name, PATCHES[1]!.name)
  t.deepEqual(machine.state.source, { kind: 'slot', index: 0 })
})

test('another key between the two presses keeps nothing', (t) => {
  const { machine } = makeMachine()
  machine.keepInSlot(1, 'press')
  machine.hearKey(undefined, 'press')
  machine.keepInSlot(1, 'press')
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
  machine.clear('press')
  t.true(machine.looper.hasLoop)
  machine.clear('press')
  t.false(machine.looper.hasLoop)
  t.regex(machine.message ?? '', /^Cleared the loop/v)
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

test('mute turns every sound off and back on', (t) => {
  const { machine, output } = makeMachine()
  t.false(machine.muted)
  machine.keyDown('a')
  output.advance(0.3)
  t.true(output.peak() > 0)
  machine.toggleMute()
  t.true(machine.muted)
  let from = output.heard.length
  output.advance(0.3)
  t.is(output.peak(from), 0)
  // A key played while muted lights up but isn't heard.
  machine.keyDown('d')
  output.advance(0.3)
  t.deepEqual(machine.heldNotes, [60, 64])
  t.is(output.peak(from), 0)
  machine.toggleMute()
  t.false(machine.muted)
  from = output.heard.length
  output.advance(0.1)
  t.true(output.peak(from) > 0)
  machine.dispose()
})

test('while muted the loop keeps time but plays nothing, and the arpeggiator too', (t) => {
  const { machine, engine, output } = makeMachine()
  machine.record()
  output.advance(0.1)
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  machine.record()
  t.is(machine.looper.state, 'playing')
  machine.toggleArp()
  machine.toggleHold()
  machine.keyDown('g')
  machine.keyUp('g')
  machine.toggleMute()
  const from = output.heard.length
  const beat = machine.looper.beatAt()
  output.advance(3)
  t.is(output.peak(from), 0)
  t.true(machine.looper.running)
  t.notDeepEqual(machine.looper.beatAt(), beat)
  t.true(engine.arpeggiating)
  machine.dispose()
})

test('notes played while muted stay out of the loop', (t) => {
  const { machine, output } = makeMachine()
  machine.record()
  output.advance(0.1)
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  machine.toggleMute()
  machine.keyDown('g')
  output.advance(0.2)
  machine.keyUp('g')
  machine.toggleArp()
  machine.keyDown('d')
  output.advance(0.5)
  machine.keyUp('d')
  machine.record()
  const notes = machine.looper
    .kept()!
    .layers.flat()
    .map((note) => note.midi)
  t.deepEqual(notes, [60])
  machine.dispose()
})

const recordLoop = (made: ReturnType<typeof makeMachine>) => {
  const { machine, output } = made
  machine.record()
  output.advance(0.1)
  machine.keyDown('a')
  output.advance(0.2)
  machine.keyUp('a')
  output.advance(0.2)
  machine.keyDown('d')
  output.advance(0.2)
  machine.keyUp('d')
  output.advance(1)
  machine.record()
}

const loopNotes = (machine: ReturnType<typeof makeMachine>['machine']) =>
  (machine.looper.kept()?.layers.flat() ?? [])
    .map((note) => note.midi)
    .toSorted((a, b) => a - b)

test('Ctrl+Y brings back a note taken back, where it was', (t) => {
  const made = makeMachine()
  const { machine } = made
  recordLoop(made)
  t.deepEqual(loopNotes(machine), [60, 64])
  const before = machine.looper.kept()!.layers.flat()
  machine.takeBackNote()
  t.deepEqual(loopNotes(machine), [60])
  t.is(machine.looper.canBringBack, 1)
  machine.bringBack()
  t.is(machine.message, 'Brought back E4')
  t.deepEqual(machine.looper.kept()!.layers.flat(), before)
  machine.bringBack()
  t.is(machine.message, 'Nothing to bring back')
  machine.dispose()
})

test('Ctrl+Y brings back a layer taken back', (t) => {
  const made = makeMachine()
  const { machine, output } = made
  recordLoop(made)
  output.advance(0.1)
  machine.keyDown('g')
  output.advance(0.2)
  machine.keyUp('g')
  machine.record()
  t.is(machine.looper.kept()!.layers.length, 2)
  machine.takeBackLayer()
  t.is(machine.looper.kept()!.layers.length, 1)
  t.deepEqual(loopNotes(machine), [60, 64])
  machine.bringBack()
  t.is(machine.message, 'Brought back a layer')
  t.is(machine.looper.kept()!.layers.length, 2)
  t.deepEqual(loopNotes(machine), [60, 64, 67])
  machine.dispose()
})

test('with nothing taken back, Ctrl+Y says so', (t) => {
  const made = makeMachine()
  const { machine } = made
  machine.bringBack()
  t.is(machine.message, 'Nothing to bring back')
  recordLoop(made)
  machine.bringBack()
  t.is(machine.message, 'Nothing to bring back')
  t.deepEqual(loopNotes(machine), [60, 64])
  machine.dispose()
})

test('a new note recorded after a take-back leaves nothing to bring back', (t) => {
  const made = makeMachine()
  const { machine, output } = made
  recordLoop(made)
  machine.takeBackNote()
  t.is(machine.looper.state, 'overdub')
  t.is(machine.looper.canBringBack, 1)
  output.advance(0.1)
  machine.keyDown('g')
  output.advance(0.2)
  machine.keyUp('g')
  t.is(machine.looper.canBringBack, 0)
  machine.bringBack()
  t.is(machine.message, 'Nothing to bring back')
  machine.dispose()
})

/**
Records a loop with the grid off, two notes off the 1/4 grid, then turns the
grid on at 1/4.
*/
const recordLoose = (made: ReturnType<typeof makeMachine>) => {
  recordLoop(made)
  made.machine.cycleQuantize()
  return made.machine.looper.quantize
}

const loopTicks = (machine: ReturnType<typeof makeMachine>['machine']) =>
  (machine.looper.kept()?.layers.flat() ?? [])
    .map((note) => note.tick)
    .toSorted((a, b) => a - b)

test('* snaps the notes already in the loop, and Backspace puts them back', (t) => {
  const made = makeMachine()
  const { machine } = made
  t.is(recordLoose(made), '1/4')
  const before = loopTicks(machine)
  t.true(before.some((tick) => tick % 96 !== 0))
  machine.snapLoop()
  t.regex(
    machine.message ?? '',
    /^Snapped [12] notes? to 1\/4; Backspace puts them back$/v
  )
  t.true(loopTicks(machine).every((tick) => tick % 96 === 0))
  t.deepEqual(loopNotes(machine), [60, 64])
  machine.snapLoop()
  t.is(machine.message, 'Every note is on the 1/4 grid already')
  machine.takeBackNote()
  t.regex(
    machine.message ?? '',
    /^Put [12] notes? back where you played them$/v
  )
  t.deepEqual(loopTicks(machine), before)
  machine.bringBack()
  t.regex(machine.message ?? '', /^Snapped [12] notes? again$/v)
  t.true(loopTicks(machine).every((tick) => tick % 96 === 0))
  machine.dispose()
})

test('* says what to do with the grid off or no loop yet', (t) => {
  const made = makeMachine()
  const { machine } = made
  machine.snapLoop()
  t.is(machine.message, 'Nothing to snap yet')
  recordLoop(made)
  machine.snapLoop()
  t.is(machine.message, 'Pick a grid with 8 first, then * snaps the loop to it')
  machine.dispose()
})

test('with take-backs off, * snaps without offering Backspace', (t) => {
  const made = makeMachine(defaultState(), { undo: 0 })
  t.is(recordLoose(made), '1/4')
  made.machine.snapLoop()
  t.regex(made.machine.message ?? '', /^Snapped [12] notes? to 1\/4$/v)
  made.machine.dispose()
})

test('a loop playing chords on Warm Pad stops dead after V moves to Saw Lead', (t) => {
  // The drone from the review: a poly loop, a switch to a legato patch while
  // its notes sound, then stop. tSoundKit 0.23 hands the held voices over.
  const { machine, engine, output } = makeMachine()
  t.is(machine.patch.name, 'Warm Pad')
  machine.nextChord(1)
  machine.record()
  output.advance(0.1)
  machine.keyDown('a')
  output.advance(1.5)
  machine.keyUp('a')
  output.advance(0.5)
  machine.record()
  machine.record()
  t.is(machine.looper.state, 'playing')
  // Wait until the loop's chord sounds.
  for (let step = 0; step < 100 && engine.synth.held.length < 2; step++) {
    output.advance(0.05)
  }

  t.true(engine.synth.held.length >= 2)
  while (machine.patch.name !== 'Saw Lead') {
    machine.nextPatch(1)
  }

  t.not(machine.patch.voiceMode, 'poly')
  output.advance(0.1)
  machine.playStop()
  t.false(machine.looper.running)
  output.advance(4)
  t.deepEqual(engine.synth.notes, [])
  const from = output.heard.length
  output.advance(0.5)
  t.true(output.peak(from) < 1e-4)
  machine.dispose()
})

test('a problem stays through note keys until Esc; help can still list it', (t) => {
  const { machine } = makeMachine()
  machine.problem('No sound player: install SoX', 'sound')
  machine.keyDown('a')
  machine.keyUp('a')
  // A newer notice shows over the problem for its few seconds.
  machine.octave(1)
  t.is(machine.message, 'Keys play from C5')
  machine.silence()
  t.not(machine.message, 'No sound player: install SoX')
  t.deepEqual(machine.messages.recall(), ['! No sound player: install SoX'])
  machine.dispose()
})

test('a notice survives the notes played after it', (t) => {
  const { machine } = makeMachine()
  machine.octave(1)
  machine.keyDown('a')
  machine.keyUp('a')
  t.is(machine.message, 'Keys play from C5')
  machine.dispose()
})

test('V away from an edited patch switches at once, says so, and Ctrl+Y brings it back', (t) => {
  const { machine } = makeMachine()
  machine.nudge(1)
  t.true(machine.edited)
  const edited = { ...machine.patch }
  machine.nextPatch(1)
  t.is(machine.patch.name, 'Glass Pad')
  t.regex(
    machine.message ?? '',
    /^Glass Pad \(3 of \d+\) · replaced your edited Warm Pad\*; Ctrl\+Y brings it back$/v
  )
  machine.bringBack()
  t.deepEqual(machine.patch, edited)
  t.true(machine.edited)
  t.deepEqual(machine.state.source, { kind: 'factory', index: 1 })
  t.is(machine.message, 'Brought back your edited Warm Pad*')
  // An unedited patch switched away from leaves nothing for Ctrl+Y.
  machine.loadSlot(0)
  machine.nudge(-1)
  machine.nextPatch(1)
  machine.nextPatch(1)
  t.notRegex(machine.message ?? '', /replaced/v)
  machine.dispose()
})

test('a number key away from an edited patch can be taken back too', (t) => {
  const { machine } = makeMachine()
  machine.keepInSlot(0, 'press')
  machine.keepInSlot(0, 'press')
  machine.nextPatch(1)
  machine.nudge(1)
  machine.loadSlot(0)
  t.regex(machine.message ?? '', /replaced your edited Init\*/v)
  machine.bringBack()
  t.is(machine.patch.name, 'Init')
  t.true(machine.edited)
  machine.dispose()
})

test('a clear can be taken back with Backspace and done again with Ctrl+Y', (t) => {
  const { machine, output } = makeMachine()
  machine.record()
  machine.keyDown('a')
  output.advance(0.5)
  machine.keyUp('a')
  machine.record()
  machine.clear('press')
  machine.clear('press')
  t.false(machine.looper.hasLoop)
  t.is(machine.message, 'Cleared the loop · Backspace brings it back')
  machine.takeBackNote()
  t.true(machine.looper.hasLoop)
  t.is(machine.message, 'Brought back the loop · Ctrl+Y clears it again')
  machine.bringBack()
  t.false(machine.looper.hasLoop)
  machine.dispose()
})

test('a chord on a one-voice patch lights only the note it plays, and says why', (t) => {
  const { machine, engine, output } = makeMachine()
  machine.nextChord(1)
  while (machine.patch.name !== 'Saw Lead') {
    machine.nextPatch(1)
  }

  t.regex(
    machine.message ?? '',
    /Saw Lead plays one note at a time: chords play their top note$/v
  )
  machine.keyDown('a')
  output.advance(0.05)
  const top = Math.max(...engine.synth.held)
  t.deepEqual(machine.heldNotes, [top])
  t.deepEqual(engine.synth.held, [top])
  t.is(machine.chord, undefined)
  machine.keyUp('a')
  machine.nextChord(1)
  t.is(
    machine.message,
    'Saw Lead plays one note at a time: chords play their top note'
  )
  machine.dispose()
})

test('a held arpeggio while overdubbing goes in for one pass, then the loop plays it', (t) => {
  const { machine, engine, output } = makeMachine()
  // A one-bar loop to play over.
  machine.record()
  output.advance(0.1)
  machine.keyDown('a')
  output.advance(0.2)
  machine.keyUp('a')
  output.advance(2.5)
  machine.record()
  t.is(machine.looper.state, 'overdub')
  const bar = machine.looper.loopTicks
  t.true(bar > 0)
  machine.toggleArp()
  machine.toggleHold()
  machine.keyDown('g')
  output.advance(0.05)
  machine.keyUp('g')
  // Three passes of the loop with the arpeggio held.
  output.advance(3 * (60 / machine.looper.tempo) * 4 + 0.5)
  const notes = machine.looper.kept()!.layers.flat()
  const arpNotes = notes.filter((note) => note.midi === 67)
  // One pass of sixteenths at most, not three.
  t.true(arpNotes.length > 4, String(arpNotes.length))
  t.true(arpNotes.length <= 17, String(arpNotes.length))
  t.false(engine.arp.active)
  t.regex(machine.message ?? '', /plays from there now/v)
  machine.dispose()
})
