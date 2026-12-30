import test from 'ava'
import { defaultState } from '../state.js'
import { makeMachine } from './helpers.js'

const played = () => {
  const made = makeMachine()
  const { machine, output } = made
  return {
    ...made,
    said: () => machine.messages.current()?.text ?? '',
    play(key: string, seconds = 0.2) {
      machine.keyDown(key)
      output.advance(seconds)
      machine.keyUp(key)
      output.advance(seconds)
    },
  }
}

test('6 or Capture keeps what was played, as a loop and then a layer', (t) => {
  const { machine, play, said } = played()
  machine.capture()
  t.regex(said(), /^Nothing to capture/v)
  play('a')
  play('d')
  machine.pressButton('capture')
  t.is(machine.looper.state, 'playing')
  t.is(machine.looper.notes().length, 2)
  t.regex(said(), /^Captured 2 notes as a loop/v)
  play('g')
  machine.pressButton('capture')
  t.is(machine.looper.layerCount, 2)
  t.regex(said(), /^Captured 1 note as a new layer/v)
  machine.takeBackLayer()
  t.is(machine.looper.layerCount, 1)
  machine.dispose()
})

test("the arpeggiator's notes are captured", (t) => {
  const { machine, output } = played()
  machine.toggleArp()
  machine.keyDown('a')
  machine.keyDown('d')
  output.advance(2)
  machine.keyUp('a')
  machine.keyUp('d')
  t.is(machine.looper.notes().length, 0)
  machine.capture()
  t.true(machine.looper.notes().length > 4)
  machine.dispose()
})

test('the track buttons go through the loops, and copying fills an empty one', (t) => {
  const { machine, play, said } = played()
  machine.copyLoop()
  t.is(said(), 'There is no loop to copy')
  play('a')
  machine.capture()
  machine.playStop()
  machine.copyLoop()
  t.is(machine.looper.loopIndex, 1)
  t.is(machine.looper.notes().length, 1)
  machine.pressButton('nextTrack')
  t.is(machine.looper.loopIndex, 2)
  t.false(machine.looper.hasLoop)
  machine.pressButton('previousTrack')
  machine.pressButton('previousTrack')
  t.is(machine.looper.loopIndex, 0)
  machine.dispose()
})

test('--fresh starts beside the loop from last time', (t) => {
  const first = played()
  first.play('a')
  first.machine.capture()
  const loop = first.machine.looper.keptLoops()
  first.machine.dispose()
  const { machine } = makeMachine(defaultState(), { loop, fresh: true })
  t.is(machine.looper.loopIndex, 1)
  t.false(machine.looper.hasLoop)
  machine.stepLoop(-1)
  t.is(machine.looper.notes().length, 1)
  machine.dispose()
})
