import test from 'ava'
import type { KeptLoop } from '@gfargo/tsoundkit/loop-file'
import { PATCHES } from '@gfargo/tsoundkit/patches'
import {
  exportFormat,
  freeExportBase,
  loopSeconds,
  loopToMidi,
  loopToWav,
  MAX_TAIL_SECONDS,
  wavProblem,
} from '../export.js'

// One bar at 120 BPM: two seconds.
const LOOP: KeptLoop = {
  tempo: 120,
  quantize: 'off',
  click: false,
  loopTicks: 384,
  layers: [
    [{ midi: 60, tick: 0, length: 96, velocity: 100 }],
    [{ midi: 67, tick: 192, length: 96, velocity: 90 }],
  ],
}

const ascii = (bytes: Uint8Array, from: number, to: number) =>
  String.fromCodePoint(...bytes.subarray(from, to))

test('a loop is as long as its bars at its tempo', (t) => {
  t.is(loopSeconds(LOOP), 2)
})

test('the loop as MIDI has every layer on one track', (t) => {
  const midi = loopToMidi(LOOP, { loops: 2 })
  t.is(ascii(midi, 0, 4), 'MThd')
  t.is(ascii(midi, 14, 18), 'MTrk')
  let noteOns = 0
  for (let index = 22; index < midi.length - 2; index++) {
    if ((midi[index]! & 0xf0) === 0x90 && midi[index + 2]! > 0) {
      noteOns++
    }
  }

  t.true(noteOns >= 4)
})

test('the loop as WAV plays the loop and lets the last notes ring', async (t) => {
  const sampleRate = 8000
  const wav = await loopToWav(LOOP, PATCHES[0]!, { sampleRate })
  t.is(ascii(wav, 0, 4), 'RIFF')
  t.is(ascii(wav, 8, 12), 'WAVE')
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  t.is(view.getUint16(22, true), 2)
  t.is(view.getUint32(24, true), sampleRate)
  const seconds = (wav.length - 44) / 4 / sampleRate
  t.true(seconds >= 2)
  t.true(seconds <= 2 + MAX_TAIL_SECONDS)
})

test('too long a loop is no WAV', (t) => {
  t.is(wavProblem(LOOP), undefined)
  t.regex(
    wavProblem({ ...LOOP, tempo: 40, loopTicks: 384 * 300 }) ?? '',
    /Too long/v
  )
})

test('the file name says the format', (t) => {
  t.is(exportFormat('loop.wav'), 'wav')
  t.is(exportFormat('LOOP.MID'), 'mid')
  t.is(exportFormat('loop.midi'), 'mid')
  t.is(exportFormat('loop.mp3'), undefined)
})

test('an export never writes over an earlier one', (t) => {
  const taken = new Set(['loop.wav', 'loop-2.mid'])
  t.is(
    freeExportBase('loop', ['wav', 'mid'], (file) => taken.has(file)),
    'loop-3'
  )
  t.is(
    freeExportBase('new', ['wav'], () => false),
    'new'
  )
})
