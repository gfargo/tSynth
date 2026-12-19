import path from 'node:path'
import { Limiter } from '@gfargo/tsoundkit/dsp'
import type { KeptLoop } from '@gfargo/tsoundkit/loop-file'
import { PPQ } from '@gfargo/tsoundkit/looper'
import { encodeMidi } from '@gfargo/tsoundkit/midi'
import type { Patch } from '@gfargo/tsoundkit/patches'
import {
  runSlices,
  wavInSlices,
  wavLengthProblem,
  type RunSlicesOptions,
  type SliceWork,
} from '@gfargo/tsoundkit/wav-export'
import { CHANNELS, SynthEngine } from './engine.js'

export const EXPORT_RATE = 44_100

/**
The longest tail after the loop's last pass, in seconds: long enough for a
pad's release, short enough that a drone doesn't run on.
*/
export const MAX_TAIL_SECONDS = 8

export { MAX_WAV_SECONDS } from '@gfargo/tsoundkit/wav-export'

const BLOCK = 512

/**
Frames rendered between slices, so the app keeps playing while it exports.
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
it plays in tSynth: the audio as interleaved stereo, starting on the first
frame. Work done a slice at a time, for `runSlices` or `exportWav` to give
way to the app between slices.

@yields How far it has got, from 0 to 1, after each slice.
*/
export function* renderLoop(
  loop: KeptLoop,
  patch: Patch,
  {
    loops = 1,
    sampleRate = EXPORT_RATE,
  }: { loops?: number; sampleRate?: number } = {}
): SliceWork<Float32Array> {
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
  const blocks: Float32Array[] = []
  let sinceYield = 0
  while (
    engine.frame < end ||
    (engine.frame < limit && engine.synth.sounding > 0)
  ) {
    blocks.push(limiter.process(engine.render(BLOCK)))
    sinceYield += BLOCK
    if (sinceYield < SLICE) {
      continue
    }

    sinceYield = 0
    // Rendering is most of the work, so it is most of the progress.
    yield Math.min(1, engine.frame / limit)
  }

  // The limiter holds back its look-ahead: let it out.
  blocks.push(limiter.process(new Float32Array(limiter.latency * CHANNELS)))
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

  // Skip the limiter's delay, so the loop starts on the first frame.
  return audio.subarray(limiter.latency * CHANNELS)
}

/**
How long the loop plays in a WAV file, in seconds, `loops` times through
(not counting the tail).
*/
export const exportSeconds = (loop: KeptLoop, loops = 1): number =>
  loopSeconds(loop) * loops

/**
Why the loop can't be written as a WAV file, or undefined.
*/
export const wavProblem = (loop: KeptLoop, loops = 1): string | undefined =>
  wavLengthProblem(exportSeconds(loop, loops))

/**
The loop as a WAV file, played with `patch`. It gives way to the event loop
between slices, so the screen keeps drawing; `pause` and `onProgress` are
`runSlices`' own.
*/
export const loopToWav = async (
  loop: KeptLoop,
  patch: Patch,
  {
    loops,
    sampleRate = EXPORT_RATE,
    ...run
  }: { loops?: number; sampleRate?: number } & RunSlicesOptions = {}
): Promise<Uint8Array> =>
  runSlices(
    wavInSlices(renderLoop(loop, patch, { loops, sampleRate }), {
      sampleRate,
      channels: CHANNELS,
    }),
    run
  )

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
