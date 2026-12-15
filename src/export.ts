import path from 'node:path'
import { setImmediate } from 'node:timers/promises'
import { Limiter } from '@gfargo/tsoundkit/dsp'
import type { KeptLoop } from '@gfargo/tsoundkit/loop-file'
import { PPQ } from '@gfargo/tsoundkit/looper'
import { encodeMidi } from '@gfargo/tsoundkit/midi'
import type { Patch } from '@gfargo/tsoundkit/patches'
import { encodeWav } from '@gfargo/tsoundkit/wav'
import { CHANNELS, SynthEngine } from './engine.js'

export const EXPORT_RATE = 44_100

/**
The longest tail after the loop's last pass, in seconds: long enough for a
pad's release, short enough that a drone doesn't run on.
*/
export const MAX_TAIL_SECONDS = 8

/**
The longest loop a WAV is written for, in seconds. The file is built in
memory.
*/
export const MAX_WAV_SECONDS = 20 * 60

const BLOCK = 512

/**
Frames rendered between pauses, so the app keeps playing while it exports.
*/
const SLICE = 8192

/**
Every note of the loop, layers together, in the order they play.
*/
export const loopNotes = (loop: KeptLoop) =>
  loop.layers.flat().toSorted((a, b) => a.tick - b.tick)

/**
How long one pass of the loop is, in seconds.
*/
export const loopSeconds = (
  loop: Pick<KeptLoop, 'loopTicks' | 'tempo'>
): number => ((loop.loopTicks / PPQ) * 60) / loop.tempo

/**
The loop as a MIDI file, one track, as long as the loop.
*/
export const loopToMidi = (
  loop: KeptLoop,
  { loops = 1, name = 'tSynth loop' }: { loops?: number; name?: string } = {}
): Uint8Array => {
  const notes = loopNotes(loop)
  const passes = Array.from({ length: loops }, (_empty, pass) =>
    notes.map((note) => ({
      tick: note.tick + pass * loop.loopTicks,
      note: note.midi,
      velocity: note.velocity,
      duration: Math.max(1, note.length),
    }))
  ).flat()
  return encodeMidi([{ name: 'tSynth', channel: 0, notes: passes }], {
    tempo: loop.tempo,
    ticksPerBeat: PPQ,
    end: loop.loopTicks * loops,
    name,
  })
}

/**
Render the loop with `patch`, `loops` times through and then its tail, as
it plays in tSynth. Gives way to the app between slices of work.

@yields Each block of audio, interleaved stereo.
*/
async function* renderLoop(
  loop: KeptLoop,
  patch: Patch,
  {
    loops = 1,
    sampleRate = EXPORT_RATE,
  }: { loops?: number; sampleRate?: number }
): AsyncGenerator<Float32Array> {
  const engine = new SynthEngine(sampleRate, patch)
  const framesPerTick = (60 * sampleRate) / (loop.tempo * PPQ)
  const passFrames = loop.loopTicks * framesPerTick
  for (let pass = 0; pass < loops; pass++) {
    for (const note of loopNotes(loop)) {
      const on = Math.round(pass * passFrames + note.tick * framesPerTick)
      const off = Math.round(
        pass * passFrames +
          (note.tick + Math.max(1, note.length)) * framesPerTick
      )
      engine.scheduleNote(note.midi, on, off, note.velocity)
    }
  }

  const end = Math.round(loops * passFrames)
  const limit = end + Math.round(MAX_TAIL_SECONDS * sampleRate)
  const limiter = new Limiter({ sampleRate, channels: CHANNELS })
  let sinceYield = 0
  while (
    engine.frame < end ||
    (engine.frame < limit && engine.synth.sounding > 0)
  ) {
    yield limiter.process(engine.render(BLOCK))
    sinceYield += BLOCK
    if (sinceYield < SLICE) {
      continue
    }

    sinceYield = 0
    // eslint-disable-next-line no-await-in-loop -- one slice at a time
    await setImmediate()
  }

  // The limiter holds back its look-ahead: let it out.
  yield limiter.process(new Float32Array(limiter.latency * CHANNELS))
}

/**
Why the loop can't be written as a WAV file, or undefined.
*/
export const wavProblem = (loop: KeptLoop, loops = 1): string | undefined =>
  loopSeconds(loop) * loops > MAX_WAV_SECONDS
    ? `Too long for a WAV file: the most is ${MAX_WAV_SECONDS / 60} minutes`
    : undefined

/**
The loop as a WAV file, played with `patch`.
*/
export const loopToWav = async (
  loop: KeptLoop,
  patch: Patch,
  options: { loops?: number; sampleRate?: number } = {}
): Promise<Uint8Array> => {
  const sampleRate = options.sampleRate ?? EXPORT_RATE
  const limiter = new Limiter({ sampleRate, channels: CHANNELS })
  const blocks: Float32Array[] = []
  // Array.fromAsync isn't in the ES2024 library tSynth builds against.
  // eslint-disable-next-line unicorn/prefer-array-from-async
  for await (const block of renderLoop(loop, patch, options)) {
    blocks.push(block)
  }

  // Skip the limiter's delay, so the loop starts on the first frame.
  let total = 0
  for (const block of blocks) {
    total += block.length
  }

  const audio = new Float32Array(total)
  let at = 0
  for (const block of blocks) {
    audio.set(block, at)
    at += block.length
  }

  return encodeWav(
    audio.subarray(limiter.latency * CHANNELS),
    sampleRate,
    CHANNELS
  )
}

/**
The most times `--loops` plays the loop through.
*/
export const MAX_LOOPS = 64

export type ExportFormat = 'wav' | 'mid'

export const exportFormat = (file: string): ExportFormat | undefined => {
  const extension = path.extname(file).toLowerCase()
  if (extension === '.wav') {
    return 'wav'
  }

  return extension === '.mid' || extension === '.midi' ? 'mid' : undefined
}

/**
A file name not taken yet with any of `extensions`: `base`, or `base-2`,
`base-3` and so on.
*/
export const freeExportBase = (
  base: string,
  extensions: readonly string[],
  exists: (file: string) => boolean
): string => {
  for (let count = 1; ; count++) {
    const name = count === 1 ? base : `${base}-${count}`
    if (extensions.every((extension) => !exists(`${name}.${extension}`))) {
      return name
    }
  }
}
