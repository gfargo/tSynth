import test from 'ava'
import { playKey } from '@gfargo/tsoundkit/scales'
import { makeMachine } from './helpers.js'

const event = (note: number) => ({
  device: 'Keys',
  channel: 0,
  key: `midi 0 0 ${note}`,
  note,
})

test('in a key, every note played is one of its own', (t) => {
  playKey.set('D celtic')
  const { machine, engine, output } = makeMachine()
  const strike = (note: number) => {
    machine.hearMidi({ type: 'noteOn', ...event(note), velocity: 80 })
  }

  const letGo = (note: number) => {
    machine.hearMidi({ type: 'noteOff', ...event(note) })
  }

  const held = () => {
    output.advance(0.02)
    return engine.synth.held
  }

  strike(70)
  t.deepEqual(held(), [69], 'B♭ plays A')
  strike(69)
  letGo(70)
  t.deepEqual(held(), [69], 'A goes on under the other key')
  letGo(69)
  t.deepEqual(held(), [])
  playKey.set('')
  strike(70)
  t.deepEqual(held(), [70])
  machine.dispose()
})
