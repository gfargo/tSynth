import test from 'ava'
import { PATCHES } from '@gfargo/tsoundkit/patches'
import { SynthEngine } from '../engine.js'
import { FakeOutput, RATE } from './helpers.js'

const setup = () => {
  const engine = new SynthEngine(RATE, PATCHES[0])
  const output = new FakeOutput(engine)
  return { engine, output }
}

test('a note sounds from its frame and stops after it is let go', (t) => {
  const { engine, output } = setup()
  engine.noteOn(60, 0.8, 400)
  output.advance(0.1)
  t.true(output.peak(0) > 0)
  t.true(output.heard.slice(0, 400).every((sample) => sample === 0))
  t.deepEqual(engine.synth.notes, [60])
  engine.noteOff(60, engine.frame)
  output.advance(2)
  const end = output.heard.length
  output.advance(0.1)
  t.is(output.peak(end), 0)
})

test('a note held by a key and the loop sounds until both let go', (t) => {
  const { engine, output } = setup()
  engine.noteOn(64, 0.8, 0, 'key')
  engine.noteOn(64, 0.8, 0, 'loop')
  output.advance(0.01)
  engine.noteOff(64, engine.frame, 'loop')
  output.advance(0.01)
  t.deepEqual(engine.synth.held, [64])
  engine.releaseKeys()
  output.advance(0.01)
  t.deepEqual(engine.synth.held, [])
})

test('the arpeggiator steps on the frame, at the tempo', (t) => {
  const { engine, output } = setup()
  const steps: number[] = []
  engine.onArpNote = ({ on }) => {
    steps.push(on)
  }

  engine.setArp(true)
  engine.arp.press(60)
  engine.arp.press(64)
  // 120 BPM in sixteenths: 8 steps a second, 1000 frames apart.
  output.advance(1)
  t.is(steps.length, 8)
  t.deepEqual(
    steps.slice(1).map((frame, index) => frame - steps[index]!),
    Array.from({ length: 7 }, () => 1000)
  )
})

test('the arpeggiator lines up with the beat it is given', (t) => {
  const { engine, output } = setup()
  const steps: number[] = []
  engine.arpClock = { tempo: () => 120, beatFrame: () => 250 }
  engine.onArpNote = ({ on }) => {
    steps.push(on)
  }

  output.advance(0.1)
  engine.setArp(true)
  engine.arp.press(60)
  output.advance(0.5)
  t.is(steps[0], 1250)
})

test('turning the arpeggiator off lets go of its notes', (t) => {
  const { engine, output } = setup()
  engine.setArp(true)
  engine.arp.press(60)
  output.advance(0.05)
  engine.setArp(false)
  t.false(engine.arpeggiating)
  t.is(engine.arp.notes.length, 0)
  output.advance(3)
  t.deepEqual(engine.synth.notes, [])
})

test('silence drops every note, waiting or sounding', (t) => {
  const { engine, output } = setup()
  engine.noteOn(60, 0.8, 0)
  engine.scheduleNote(67, 2000, 3000, 100)
  engine.scheduleClick(100, true)
  output.advance(0.01)
  engine.silence()
  const from = output.heard.length
  output.advance(1)
  t.deepEqual(engine.synth.notes, [])
  t.true(output.peak(from) < 0.05)
})

test('a click is heard where it is scheduled', (t) => {
  const { engine, output } = setup()
  engine.scheduleClick(800, false)
  output.advance(0.2)
  t.true(output.heard.slice(0, 800).every((sample) => sample === 0))
  t.true(output.peak(800) > 0)
})

const MONO = PATCHES.find((patch) => patch.voiceMode === 'mono')!

/**
One long loop note, with a key over it or not.
*/
const loopWithKey = ({ loop = true, key = true, recording = false }) => {
  const engine = new SynthEngine(RATE, MONO)
  engine.recording = () => recording
  if (loop) {
    engine.scheduleNote(48, 0, RATE, 100)
  }

  if (key) {
    engine.noteOn(67, 0.8, 500)
    engine.noteOff(67, 4500)
  }

  return { engine, audio: engine.render(RATE / 2) }
}

test('a solo on a one-voice patch plays over the loop, which sounds the same', (t) => {
  const both = loopWithKey({}).audio
  const loop = loopWithKey({ key: false }).audio
  const key = loopWithKey({ loop: false }).audio
  t.true(key.some((value) => Math.abs(value) > 0.01))
  let furthest = 0
  for (const [index, value] of both.entries()) {
    furthest = Math.max(furthest, Math.abs(value - loop[index]! - key[index]!))
  }

  // The solo's LFO starts with its first note, so allow for its sway.
  t.true(furthest < 0.05, String(furthest))
})

test('while recording, a key shares the one voice with the loop', (t) => {
  const { engine } = loopWithKey({ recording: true })
  t.is(engine.solo.sounding, 0)
})

test('a key ends its note after recording starts under it, and the loop goes on', (t) => {
  const engine = new SynthEngine(RATE, MONO)
  let recording = false
  engine.recording = () => recording
  engine.scheduleNote(48, 0, RATE * 4, 100)
  engine.noteOn(48, 0.8, 0)
  engine.render(1000)
  t.deepEqual(engine.solo.held, [48])
  recording = true
  engine.noteOff(48, engine.frame)
  engine.render(1000)
  t.deepEqual(engine.solo.held, [])
  t.deepEqual(engine.synth.held, [48])
  engine.silence()
  t.deepEqual(engine.notes, [])
})
