import test from 'ava'
import type {
  MidiInputEvent,
  MidiInputListener,
} from '@gfargo/tsoundkit/midi-input'
import { delay, eventually, shows } from '@gfargo/tsoundkit/testing'
import { renderSized } from '@gfargo/tsoundkit/testing/ink'
import React from 'react'
import { PLAIN_VELOCITY, type SynthMachine } from '../machine.js'
import App, { headerParts } from '../ui/app.js'
import { helpNotesText } from '../ui/help.js'
import { makeMachine } from './helpers.js'

const from = (note: number) => ({
  device: 'Keys',
  channel: 0,
  key: `midi 0 0 ${note}`,
  note,
})

/**
A MIDI keyboard playing `hear`: a machine, or the app listening to it.
*/
const keyboard = (hear: (event: MidiInputEvent) => void) => ({
  strike(note: number, velocity = 80) {
    hear({ type: 'noteOn', ...from(note), velocity })
  },
  letGo(note: number) {
    hear({ type: 'noteOff', ...from(note) })
  },
  pedal(down: boolean) {
    hear({ type: 'pedal', down })
  },
  modWheel(value: number) {
    hear({ type: 'control', device: 'Keys', channel: 0, controller: 1, value })
  },
})

const makePlayed = () => {
  const made = makeMachine()
  const { machine, engine, output } = made
  return {
    ...made,
    ...keyboard((event) => {
      machine.hearMidi(event)
    }),
    held() {
      output.advance(0.02)
      return engine.synth.held
    },
  }
}

const arpNotes = (machine: SynthMachine): number[] =>
  [...machine.engine.arp.notes].toSorted((a, b) => a - b)

test('a MIDI note plays at its own pitch, whatever octave the letters are on', (t) => {
  const { machine, strike, letGo, held } = makePlayed()
  machine.octave(2)
  strike(21)
  strike(108)
  t.deepEqual(held(), [21, 108])
  t.deepEqual(machine.heldNotes, [21, 108])
  letGo(21)
  t.deepEqual(held(), [108])
  letGo(108)
  t.deepEqual(held(), [])
  machine.dispose()
})

test('drum pads, on channel 10, play nothing', (t) => {
  const { machine, held } = makePlayed()
  const pad = { ...from(36), channel: 9, key: 'midi 0 9 36' }
  machine.hearMidi({ type: 'noteOn', ...pad, velocity: 100 })
  t.deepEqual(held(), [])
  machine.hearMidi({ type: 'noteOff', ...pad })
  t.deepEqual(machine.heldNotes, [])
  machine.dispose()
})

test('it plays as hard as it is struck', (t) => {
  const { machine, engine, strike } = makePlayed()
  const played: number[] = []
  const { noteOn } = engine
  engine.noteOn = (midi, velocity, ...rest) => {
    played.push(Math.round(velocity * 127))
    noteOn.call(engine, midi, velocity, ...rest)
  }

  strike(60, 1)
  strike(64, 127)
  t.deepEqual(played, [1, 127])
  machine.dispose()
})

test('its notes are recorded with their velocity', (t) => {
  const { machine, output, strike, letGo } = makePlayed()
  machine.record()
  strike(62, 45)
  output.advance(0.5)
  letGo(62)
  output.advance(0.2)
  machine.record()
  const notes = machine.looper.notes()
  t.is(notes.length, 1)
  t.like(notes[0], { midi: 62, velocity: 45 })
  machine.dispose()
})

test('the chord shape plays from its keys too', (t) => {
  const { machine, strike, letGo, held } = makePlayed()
  machine.nextChord(1)
  strike(60)
  t.deepEqual(held(), [60, 64, 67])
  // What was struck is what ends, even if the shape changes meanwhile.
  machine.nextChord(-1)
  letGo(60)
  t.deepEqual(held(), [])
  machine.dispose()
})

test('the pedal holds its notes let go, until it comes up', (t) => {
  const { machine, strike, letGo, pedal, held } = makePlayed()
  pedal(true)
  strike(60)
  strike(64)
  letGo(60)
  t.deepEqual(held(), [60, 64])
  pedal(false)
  t.deepEqual(held(), [64])
  letGo(64)
  t.deepEqual(held(), [])
  machine.dispose()
})

test('a note struck again under the pedal ends with the pedal', (t) => {
  const { machine, strike, letGo, pedal, held } = makePlayed()
  pedal(true)
  strike(60)
  letGo(60)
  strike(60)
  letGo(60)
  t.deepEqual(held(), [60])
  pedal(false)
  t.deepEqual(held(), [])
  machine.dispose()
})

test('a note recorded under the pedal lasts until the pedal comes up', (t) => {
  const { machine, output, strike, letGo, pedal } = makePlayed()
  machine.record()
  pedal(true)
  strike(60)
  output.advance(0.1)
  letGo(60)
  output.advance(0.9)
  pedal(false)
  output.advance(0.2)
  machine.record()
  const seconds =
    (machine.looper.notes()[0]!.length * machine.looper.framesPerTick) /
    machine.engine.sampleRate
  t.true(seconds > 0.9 && seconds < 1.1, String(seconds))
  machine.dispose()
})

test('a note held on both keyboards ends when both let go', (t) => {
  const { machine, strike, letGo, held } = makePlayed()
  machine.keyDown('a')
  strike(60)
  t.deepEqual(machine.heldNotes, [60])
  machine.keyUp('a')
  t.deepEqual(held(), [60])
  letGo(60)
  t.deepEqual(held(), [])

  machine.toggleArp()
  machine.keyDown('a')
  strike(60)
  letGo(60)
  t.deepEqual(arpNotes(machine), [60])
  machine.keyUp('a')
  t.deepEqual(arpNotes(machine), [])
  machine.dispose()
})

test('the arpeggiator plays its notes, and the pedal keeps them in it', (t) => {
  const { machine, strike, letGo, pedal } = makePlayed()
  machine.toggleArp()
  strike(60, 33)
  t.is(Math.round(machine.engine.arpVelocity * 127), 33)
  pedal(true)
  strike(64)
  letGo(60)
  letGo(64)
  t.deepEqual(arpNotes(machine), [60, 64])
  pedal(false)
  t.deepEqual(arpNotes(machine), [])
  machine.dispose()
})

test('its held notes carry over when the arpeggiator comes on or goes off', (t) => {
  const { machine, strike, letGo, pedal, held } = makePlayed()
  strike(100, 50)
  pedal(true)
  strike(103, 50)
  letGo(103)
  machine.toggleArp()
  t.deepEqual(arpNotes(machine), [100, 103])
  machine.toggleArp()
  t.deepEqual(held(), [100, 103])
  // The pedal was still holding the one let go.
  pedal(false)
  t.deepEqual(held(), [100])
  machine.dispose()
})

test('an arpeggio climbing past the top MIDI note stays in range', (t) => {
  const { machine, engine, output, strike } = makePlayed()
  const arp: number[] = []
  const { onArpNote } = engine
  engine.onArpNote = (note) => {
    arp.push(note.midi)
    return onArpNote?.(note)
  }

  machine.toggleArp()
  engine.setArpSettings({ ...machine.arp, octaves: 4 })
  strike(120)
  output.advance(1)
  t.true(arp.length >= 4)
  t.true(arp.every((note) => note === 120))
  machine.dispose()
})

test('Esc lets go of its notes, pedal and all', (t) => {
  const { machine, strike, letGo, pedal, held } = makePlayed()
  pedal(true)
  strike(60)
  strike(64)
  letGo(60)
  machine.silence()
  t.deepEqual(machine.heldNotes, [])
  t.deepEqual(held(), [])
  // The key still down comes up later: nothing more to end.
  letGo(64)
  strike(67)
  letGo(67)
  t.deepEqual(held(), [])
  machine.dispose()
})

test('the mod wheel adds vibrato without changing the patch', (t) => {
  const { machine, engine, modWheel } = makePlayed()
  const { patch } = machine
  const own = patch.lfoPitch
  modWheel(127)
  t.true(engine.patch.lfoPitch > own)
  t.is(machine.patch, patch)
  t.false(machine.edited)
  // Another setting turned meanwhile keeps the vibrato.
  machine.nudge(1)
  t.true(engine.patch.lfoPitch > own)
  t.is(machine.patch.lfoPitch, own)
  modWheel(0)
  t.is(engine.patch.lfoPitch, own)
  modWheel(127)
  machine.midiGone()
  t.is(engine.patch.lfoPitch, own)
  machine.dispose()
})

test('one of its notes forgets a "press again" question', (t) => {
  const { machine, strike } = makePlayed()
  machine.keepInSlot(0)
  strike(60)
  machine.keepInSlot(0)
  t.is(machine.state.slots[0], undefined)
  machine.dispose()
})

/**
The app with a MIDI input whose devices the test plugs in and pulls out.
*/
const renderPlayed = async (...plugged: string[]) => {
  const { machine, engine, output } = makeMachine()
  const devices = [...plugged]
  let listener: MidiInputListener | undefined
  const app = renderSized(
    <App
      machine={machine}
      midi={{
        devices,
        listen(next) {
          listener = next
          return () => {
            listener = undefined
          }
        },
      }}
    />,
    100,
    40
  )
  await eventually(() => listener !== undefined)
  await delay(20)
  return {
    machine,
    engine,
    output,
    app,
    ...keyboard((event) => listener?.event?.(event)),
    plugIn(name: string) {
      devices.push(name)
      listener?.devices?.({ connected: [name], gone: [] })
    },
    pullOut(name: string) {
      devices.splice(devices.indexOf(name), 1)
      listener?.devices?.({ connected: [], gone: [name] })
    },
    listening: () => listener !== undefined,
  }
}

test('a note let go on the frame it started on still ends', (t) => {
  const { machine, engine, strike, letGo, held } = makePlayed()
  // Nothing renders between them, as when both waited for a busy moment.
  strike(60)
  letGo(60)
  machine.keyDown('d')
  machine.keyUp('d')
  t.is(engine.frame, 0)
  t.deepEqual(held(), [])
  machine.dispose()
})

test('the app plays from it, behind the help too', async (t) => {
  const { machine, app, strike, letGo, listening } = await renderPlayed('Keys')
  t.regex(app.frame(), /midi: Keys/v)
  app.stdin.write('?')
  t.true(await shows(app.frame, /MIDI: Keys plays every note/v))
  strike(60, PLAIN_VELOCITY)
  t.deepEqual(machine.heldNotes, [60])
  letGo(60)
  t.deepEqual(machine.heldNotes, [])
  app.unmount()
  t.true(await eventually(() => !listening()))
  machine.dispose()
})

test('Esc and Ctrl+Z let go of its notes, those the pedal holds too', async (t) => {
  const { machine, app, strike, letGo, pedal } = await renderPlayed('Keys')
  for (const key of ['\u{1B}', '\u{1A}']) {
    pedal(true)
    strike(60)
    strike(64)
    letGo(60)
    t.deepEqual(machine.heldNotes, [60, 64])
    app.stdin.write(key)
    // eslint-disable-next-line no-await-in-loop -- one key at a time
    t.true(await eventually(() => machine.heldNotes.length === 0))
  }

  app.unmount()
  machine.dispose()
})

test('the header names it, plugged in or out while playing', async (t) => {
  const { machine, engine, app, plugIn, pullOut, modWheel } =
    await renderPlayed()
  t.notRegex(app.frame(), /midi/v)
  plugIn('KeyStep 37')
  t.true(await shows(app.frame, /midi: KeyStep 37/v))
  t.is(machine.message, 'KeyStep 37 connected')
  modWheel(127)
  pullOut('KeyStep 37')
  t.true(await shows(app.frame, /KeyStep 37 unplugged/v))
  t.notRegex(app.frame(), /midi: KeyStep/v)
  t.is(engine.patch.lfoPitch, machine.patch.lfoPitch)
  app.unmount()
  machine.dispose()
})

test('the header and the help say nothing of MIDI without a device', (t) => {
  const { machine } = makeMachine()
  t.false(headerParts(machine).some((part) => part.text.startsWith('midi')))
  t.false(helpNotesText().some((note) => note.startsWith('MIDI')))
  machine.dispose()
})
