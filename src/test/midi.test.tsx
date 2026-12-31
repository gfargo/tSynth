import test from 'ava'
import {
  MidiInput,
  type MidiInputEvent,
  type MidiInputListener,
} from '@gfargo/tsoundkit/midi-input'
import { detectPitch } from '@gfargo/tsoundkit/instrument'
import { midiButton } from '@gfargo/tsoundkit/jam'
import { delay, eventually, shows } from '@gfargo/tsoundkit/testing'
import { renderSized } from '@gfargo/tsoundkit/testing/ink'
import React from 'react'
import { PLAIN_VELOCITY, type SynthMachine } from '../machine.js'
import { KNOBS, knobTurn, MIDI_PARTS } from '../midi.js'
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

/**
The events the device `port` sends for `messages`, with the `midi` setting `want`, as
tSynth listens to them.
*/
const heard = (
  port: string,
  messages: ReadonlyArray<readonly number[]>,
  want?: string
): MidiInputEvent[] => {
  let send: ((bytes: number[]) => void) | undefined
  class Input {
    getPortCount() {
      return 1
    }

    getPortName() {
      return port
    }

    openPort() {
      // Only listened to.
    }

    destroy() {
      // Nothing to close.
    }

    on(_event: 'message', listener: (time: number, bytes: number[]) => void) {
      send = (bytes) => {
        listener(0, bytes)
      }
    }
  }

  const input = new MidiInput({ Input }, { want, only: MIDI_PARTS })
  const events: MidiInputEvent[] = []
  input.listen({
    event(event) {
      events.push(event)
    },
  })
  for (const bytes of messages) {
    send?.([...bytes])
  }

  input.close()
  return events
}

const LAUNCHKEY = 'Launchkey MK3 49 LKMK3 MIDI Out'
const PAD = [0x99, 36, 100]

test('drum pads play only when the setting asks for them', (t) => {
  const key = [0x90, 60, 100]
  const notes = (want?: string) =>
    heard(LAUNCHKEY, [PAD, key], want)
      .filter((event) => event.type === 'noteOn')
      .map((event) => event.note)
  t.deepEqual(notes(), [60])
  t.deepEqual(notes('auto:pads'), [36])
  t.deepEqual(notes('launchkey:keys+pads'), [36, 60])
})

test("a known controller's knobs turn the patch, from the left", (t) => {
  const { machine } = makePlayed()
  const before = machine.patch
  const turned = KNOBS.map((_key, index) => [0xb0, 21 + index, 127])
  for (const event of heard(LAUNCHKEY, turned)) {
    machine.hearMidi(event)
  }

  for (const key of KNOBS) {
    t.is(machine.patch[key], 1, key)
  }

  t.true(machine.edited)
  t.is(machine.message, 'voice volume: 100%')
  t.is(machine.patch.sustain, before.sustain)
  machine.dispose()
})

test('its faders and buttons turn nothing, even on a number set aside for a sound', (t) => {
  const { machine } = makePlayed()
  const { patch } = machine
  const fader = [0xb0, 74, 127]
  for (const event of [
    ...heard(LAUNCHKEY, [fader]),
    ...heard(LAUNCHKEY, [fader], 'auto:faders'),
  ]) {
    machine.hearMidi(event)
  }

  t.is(machine.patch, patch)
  machine.dispose()
})

test('on another device, the numbers MIDI sets aside turn the patch', (t) => {
  const { machine } = makePlayed()
  const { patch } = machine
  for (const event of heard('Some Keyboard', [
    [0xb0, 74, 0],
    [0xb0, 71, 127],
    [0xb0, 20, 127],
  ])) {
    machine.hearMidi(event)
  }

  t.deepEqual(machine.patch, { ...patch, cutoff: 0, resonance: 1 })
  machine.dispose()
})

test('a knob that goes both ways is at nothing in the middle', (t) => {
  const at = (value: number) => {
    const [event] = heard(LAUNCHKEY, [[0xb0, 23, value]])
    return event?.type === 'control' ? knobTurn(event)?.value : undefined
  }

  t.deepEqual(
    [0, 64, 127].map((value) => at(value)),
    [-1, 0, 1]
  )
})

test('a patch turned by a knob comes back with Ctrl+Y after a switch', (t) => {
  const { machine } = makePlayed()
  const [event] = heard(LAUNCHKEY, [[0xb0, 21, 10]])
  machine.hearMidi(event!)
  const turned = machine.patch
  machine.nextPatch(1)
  t.notDeepEqual(machine.patch, turned)
  machine.bringBack()
  t.deepEqual(machine.patch, turned)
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

test('the pitch wheel bends what is played, not the loop', (t) => {
  const { machine, engine, output, strike, letGo } = makePlayed()
  const pitch = () => {
    output.advance(0.3)
    const start = output.heard.length
    output.advance(0.5)
    return detectPitch(
      Float32Array.from(output.heard.slice(start)),
      engine.sampleRate
    )?.note
  }

  const bend = (value: number) => {
    machine.hearMidi({ type: 'pitchBend', device: 'Keys', channel: 0, value })
  }

  strike(57)
  t.is(pitch(), 57)
  bend(1)
  t.is(pitch(), 59)
  bend(-1)
  t.is(pitch(), 55)
  letGo(57)
  output.advance(2)
  engine.noteOn(57, 0.8, engine.frame, 'loop')
  t.is(pitch(), 57)
  machine.midiGone()
  t.is(engine.bend, 0)
  bend(1)
  machine.silence()
  t.is(engine.bend, 0)
  machine.dispose()
})

test("a Launchkey's buttons work the loop and the patch", (t) => {
  const { machine, output, strike, letGo } = makePlayed()
  const { looper } = machine
  const press = (controller: number) => {
    for (const event of heard(LAUNCHKEY, [
      [0xbf, controller, 127],
      [0xbf, controller, 0],
    ])) {
      const button = midiButton(event)
      if (
        button !== undefined &&
        button !== 'previousApp' &&
        button !== 'nextApp'
      ) {
        machine.pressButton(button)
      }
    }
  }

  const [play, stop, record, loop] = [115, 116, 117, 118]
  press(loop)
  t.regex(machine.message!, /No loop yet/v)
  press(103)
  t.is(machine.message, 'Loop 2 of 4 is empty')
  press(record)
  t.is(looper.state, 'armed')
  press(loop)
  t.is(machine.message, 'Play a note to start recording')
  t.is(looper.state, 'armed')
  strike(60)
  output.advance(0.5)
  letGo(60)
  output.advance(1)
  press(loop)
  t.is(looper.state, 'playing')
  t.is(looper.notes().length, 1)
  press(play)
  t.is(looper.state, 'playing')
  press(record)
  t.is(looper.state, 'overdub')
  press(stop)
  t.is(looper.state, 'stopped')
  press(stop)
  t.is(looper.state, 'stopped')
  // Play from the top, stopped or not.
  press(104)
  output.advance(0.7)
  t.true(looper.position() > 0)
  press(104)
  t.true(looper.position() < 10)

  const { metronome, quantize } = looper
  press(76)
  t.is(looper.metronome, !metronome)
  // It snaps what is recorded and leaves the grid, and Undo puts it back
  // before it takes back a layer.
  const ticks = () => looper.notes().map(({ tick }) => tick)
  const played = ticks()
  press(75)
  t.is(looper.quantize, quantize)
  t.true(ticks().every((tick) => tick % 120 === 0))
  t.regex(machine.message!, /^Snapped 1 note to|grid already/v)
  machine.holdQuantize()
  t.not(looper.quantize, quantize)
  press(77)
  t.deepEqual(ticks(), played)
  press(105)
  t.true(machine.muted)
  const { name } = machine.patch
  press(107)
  t.not(machine.patch.name, name)
  press(106)
  t.is(machine.patch.name, name)
  press(77)
  t.is(looper.notes().length, 0)
  machine.dispose()
})

test('Record ends the first take, and a clear comes back with Undo', (t) => {
  const { machine, output, strike, letGo } = makePlayed()
  const { looper } = machine
  machine.pressButton('record')
  strike(60)
  output.advance(0.5)
  letGo(60)
  output.advance(1)
  machine.pressButton('record')
  t.is(looper.state, 'playing')
  strike(64)
  output.advance(0.2)
  letGo(64)
  t.is(looper.notes().length, 1)
  machine.clearHeld()
  t.false(looper.hasLoop)
  machine.pressButton('undo')
  t.is(looper.notes().length, 1)
  machine.pressButton('stop')
  machine.clearHeld()
  machine.clearHeld()
  t.is(machine.message, 'There is no loop to clear')
  machine.dispose()
})

test('the header says which app the controller plays', (t) => {
  const { machine } = makePlayed()
  const text = () =>
    headerParts(machine, { midi: ['Keys'] }).map((part) => part.text)
  t.true(text().includes('midi: Keys'))
  machine.setPlaying('tbass', false)
  t.true(text().includes('midi: on tbass'))
  machine.setPlaying('tsynth', true)
  t.true(text().includes('midi: Keys'))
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
  t.true(await shows(app.frame, /1\/\d/v))
  app.stdin.write('\u{1B}[6~') // Page Down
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
