import fs from 'node:fs'
import path from 'node:path'
import test from 'ava'
import { PATCHES } from '@gfargo/tsoundkit/patches'
import { temporaryFolder } from '@gfargo/tsoundkit/testing'
import {
  defaultState,
  findPatch,
  loadState,
  parseState,
  serializeState,
} from '../state.js'

const temporaryFile = (name = 'patches.json') => {
  const folder = temporaryFolder('tsynth-')
  return path.join(folder, name)
}

test('the state starts on Warm Pad, octave 4, arpeggiator off', (t) => {
  const state = defaultState()
  t.is(state.patch.name, 'Warm Pad')
  t.deepEqual(state.source, { kind: 'factory', index: 1 })
  t.is(state.octave, 4)
  t.false(state.arpOn)
  t.is(state.slots.length, 4)
})

test('the state comes back as it was saved', (t) => {
  const state = defaultState()
  state.patch = { ...PATCHES[3]!, cutoff: 0.25 }
  state.source = { kind: 'slot', index: 2 }
  state.slots[2] = { ...PATCHES[5]! }
  state.arp = { ...state.arp, mode: 'down', hold: true }
  state.arpOn = true
  state.chord = 'min'
  state.octave = 3
  t.deepEqual(parseState(serializeState(state)), state)
})

test('anything missing or wrong falls back to its default', (t) => {
  const state = parseState(
    JSON.stringify({ version: 1, octave: 99, chord: 'nonsense', slots: 'x' })
  )
  t.is(state.octave, 7)
  t.is(state.chord, undefined)
  t.deepEqual(state.slots, defaultState().slots)
  t.throws(() => parseState('[]'), { message: /not a tSynth patch file/v })
  t.throws(() => parseState('{"version": 9}'), { message: /version 9/v })
})

test('no file yet starts fresh', (t) => {
  const loaded = loadState(temporaryFile())
  t.true(loaded.isNew)
  t.is(loaded.problem, undefined)
})

test('a file that is not a patch file is copied aside first', (t) => {
  const file = temporaryFile()
  fs.writeFileSync(file, 'not json')
  const loaded = loadState(file)
  t.true(loaded.isNew)
  t.regex(loaded.problem ?? '', /patches\.broken-\d{8}-\d{6}\.json/v)
  t.is(fs.readFileSync(loaded.backup!, 'utf8'), 'not json')
})

test('a saved file loads', (t) => {
  const file = temporaryFile()
  const state = { ...defaultState(), octave: 2 }
  fs.writeFileSync(file, `\u{FEFF}${serializeState(state)}`)
  const loaded = loadState(file)
  t.false(loaded.isNew)
  t.is(loaded.state.octave, 2)
})

test('a factory patch is found by number or name', (t) => {
  t.is(findPatch('1')?.patch.name, PATCHES[0]!.name)
  t.is(findPatch('warm pad')?.index, 1)
  t.is(findPatch(` ${PATCHES[4]!.name.toUpperCase()} `)?.index, 4)
  t.is(findPatch('0'), undefined)
  t.is(findPatch(String(PATCHES.length + 1)), undefined)
  t.is(findPatch('no such patch'), undefined)
})
