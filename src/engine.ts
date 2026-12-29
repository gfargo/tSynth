import {
  Arpeggiator,
  arpRateBeats,
  DEFAULT_ARP,
  type ArpSettings,
} from '@gfargo/tsoundkit/arp'
import { clickSounds } from '@gfargo/tsoundkit/click'
import type { LoopEngine } from '@gfargo/tsoundkit/looper'
import { DEFAULT_PATCH, type Patch } from '@gfargo/tsoundkit/patches'
import { PolySynth } from '@gfargo/tsoundkit/synth'

export const CHANNELS = 2

/**
Who started a note. A note started by more than one (a key held while the
loop plays the same pitch) sounds until the last of them lets it go.
*/
export type NoteSource = 'key' | 'loop' | 'arp'

type Event = {
  frame: number
  /**
  At the same frame, note ends come before note starts, so a note played
  again on the frame it ends starts fresh.
  */
  order: number
  run: () => void
  source?: NoteSource
  midi?: number
}

/**
Which notes one synth holds, and who holds them.
*/
class NoteHolds {
  /**
  How many sources hold each note.
  */
  private readonly total = new Map<number, number>()
  private readonly bySource: Record<NoteSource, Map<number, number>> = {
    key: new Map(),
    loop: new Map(),
    arp: new Map(),
  }

  of(source: NoteSource): ReadonlyMap<number, number> {
    return this.bySource[source]
  }

  hold(midi: number, source: NoteSource): void {
    this.total.set(midi, (this.total.get(midi) ?? 0) + 1)
    const holds = this.bySource[source]
    holds.set(midi, (holds.get(midi) ?? 0) + 1)
  }

  /**
  Returns whether that was the last hold on the note, so that it ends.
  */
  letGo(midi: number, source: NoteSource): boolean {
    const holds = this.bySource[source]
    const mine = holds.get(midi) ?? 0
    if (mine === 0) {
      return false
    }

    if (mine === 1) {
      holds.delete(midi)
    } else {
      holds.set(midi, mine - 1)
    }

    const left = (this.total.get(midi) ?? 1) - 1
    if (left > 0) {
      this.total.set(midi, left)
      return false
    }

    this.total.delete(midi)
    return true
  }

  clear(): void {
    this.total.clear()
    for (const holds of Object.values(this.bySource)) {
      holds.clear()
    }
  }
}

type Click = { sound: Float32Array; at: number }

/**
What the arpeggiator keeps time with.
*/
export type ArpClock = {
  /**
  Beats per minute.
  */
  tempo(): number
  /**
  A frame on the beat grid to line the steps up with: the loop's start
  while it plays, or the shared grid with `--sync`. Undefined lets the
  first step fall where the first key is pressed.
  */
  beatFrame?(frame: number): number | undefined
}

/**
A note the arpeggiator played: for recording it into the loop.
*/
export type ArpNote = {
  midi: number
  velocity: number
  on: number
  off: number
}

const CLICK_LEVEL = 0.45

/**
A note the arpeggiator climbed to, brought down by octaves to one MIDI has:
a loop with a higher one couldn't be opened again.
*/
const inMidiRange = (note: number): number =>
  note > 127 ? note - 12 * Math.ceil((note - 127) / 12) : note

/**
The whole instrument behind the stream: the synth, the notes and clicks
waiting for their frame, and the arpeggiator, which steps inside `render`
so every step lands on its exact frame however busy the screen is.
*/
export class SynthEngine implements LoopEngine {
  /**
  The next frame `render` produces.
  */
  frame = 0
  readonly synth: PolySynth
  /**
  What is played with a patch of one voice, so a solo sounds over the loop
  rather than in place of it. Other patches have voices enough in `synth`.
  */
  readonly solo: PolySynth
  /**
  Whether what is played goes into the loop now. It shares the loop's one
  voice then, to sound as it will once it's in there.
  */
  recording: (() => boolean) | undefined
  readonly arp: Arpeggiator
  onBlock: ((from: number, to: number) => void) | undefined
  /**
  Each note the arpeggiator is about to play. Returning `false` stops it
  playing that note.
  */
  onArpNote: ((note: ArpNote) => boolean | void) | undefined
  /**
  The frame being heard now, once there's an output to ask.
  */
  heardFrame: (() => number) | undefined
  arpClock: ArpClock = { tempo: () => 120 }
  /**
  How loud the arpeggiator plays its notes, 0 to 1.
  */
  arpVelocity = 0.8
  /**
  Whether the sound is off. Notes, the arpeggiator and the loop carry on
  behind it, unheard.
  */
  muted = false
  private arpOn = false
  /**
  The frame of the arpeggiator's next step, once it's running.
  */
  private nextStep: number | undefined
  private readonly events: Event[] = []
  private readonly clicks: Click[] = []
  private readonly clickSounds: { high: Float32Array; low: Float32Array }
  private readonly holds = new NoteHolds()
  private readonly soloHolds = new NoteHolds()

  private left = new Float32Array(0)
  private right = new Float32Array(0)

  constructor(
    readonly sampleRate: number,
    patch: Patch = DEFAULT_PATCH,
    arp: ArpSettings = DEFAULT_ARP,
    { voices = 8 }: { voices?: number } = {}
  ) {
    this.synth = new PolySynth(sampleRate, patch, { voices })
    this.solo = new PolySynth(sampleRate, patch, { voices })
    this.arp = new Arpeggiator(arp)
    this.clickSounds = clickSounds(sampleRate, { level: CLICK_LEVEL })
  }

  get patch(): Patch {
    return this.synth.patch
  }

  set patch(patch: Patch) {
    this.synth.patch = patch
    this.solo.patch = patch
  }

  /**
  The notes sounding now, low to high, held or ringing out.
  */
  get notes(): number[] {
    return [...new Set([...this.synth.notes, ...this.solo.notes])].toSorted(
      (a, b) => a - b
    )
  }

  /**
  Where the pitch wheel is, in semitones. It bends what is played, not the
  loop.
  */
  get bend(): number {
    return this.synth.bend
  }

  set bend(semitones: number) {
    this.synth.bend = semitones
    this.solo.bend = semitones
  }

  get arpeggiating(): boolean {
    return this.arpOn
  }

  /**
  Turn the arpeggiator on or off. Off lets go of what it was playing and the
  keys it was holding.
  */
  setArp(on: boolean): void {
    if (on === this.arpOn) {
      return
    }

    this.arpOn = on
    this.nextStep = undefined
    if (on) {
      return
    }

    this.arp.clear()
    this.releaseSource('arp', this.frame)
  }

  /**
  Line the next step up with the beat grid again, as when the loop starts
  or stops.
  */
  realignArp(): void {
    this.nextStep = undefined
  }

  setArpSettings(settings: ArpSettings): void {
    const changedRate = settings.rate !== this.arp.settings.rate
    const holdOff = this.arp.settings.hold && !settings.hold
    this.arp.settings = { ...settings }
    if (holdOff) {
      this.arp.setHold(false)
    }

    if (changedRate) {
      // The next step falls on the new rate's grid.
      this.nextStep = undefined
    }
  }

  /**
  Start a note at `frame` (velocity 0 to 1).
  */
  noteOn(
    midi: number,
    velocity: number,
    frame: number,
    source: NoteSource = 'key'
  ): void {
    this.schedule({
      frame,
      order: 1,
      source,
      midi,
      run: () => {
        const bends = source !== 'loop'
        if (bends && this.synth.mono && this.recording?.() !== true) {
          this.soloHolds.hold(midi, source)
          this.solo.noteOn(midi, velocity, { bends })
        } else {
          this.holds.hold(midi, source)
          this.synth.noteOn(midi, velocity, { bends })
        }
      },
    })
  }

  noteOff(midi: number, frame: number, source: NoteSource = 'key'): void {
    this.schedule({
      frame,
      order: 0,
      source,
      midi,
      run: () => {
        this.letGo(midi, source)
      },
    })
  }

  scheduleNote(midi: number, on: number, off: number, velocity: number): void {
    this.noteOn(midi, velocity / 127, on, 'loop')
    this.noteOff(midi, off, 'loop')
  }

  scheduleClick(frame: number, accent: boolean): void {
    this.clicks.push({
      sound: accent ? this.clickSounds.high : this.clickSounds.low,
      at: frame,
    })
  }

  silenceLoop(): void {
    this.dropEvents((event) => event.source === 'loop')
    this.clicks.length = 0
    this.releaseSource('loop')
  }

  silenceLoopNote(midi: number): void {
    // The loop's waiting notes of this pitch go; whatever it holds now ends.
    this.dropEvents((event) => event.source === 'loop' && event.midi === midi)
    const count = this.holds.of('loop').get(midi) ?? 0
    for (let index = 0; index < count; index++) {
      this.letGo(midi, 'loop')
    }
  }

  /**
  Let go of every note and drop everything waiting, the loop's included.
  The arpeggiator forgets its keys.
  */
  silence(): void {
    this.events.length = 0
    this.clicks.length = 0
    this.arp.clear()
    this.nextStep = undefined
    this.holds.clear()
    this.soloHolds.clear()
    this.synth.silence()
    this.solo.silence()
  }

  /**
  Let go of every note the keys are holding.
  */
  releaseKeys(frame = this.frame): void {
    this.releaseSource('key', frame)
  }

  /**
  The next `frames` frames, interleaved stereo.
  */
  render(frames: number): Float32Array {
    const from = this.frame
    const to = from + frames
    this.onBlock?.(from, to)
    this.stepArp(from, to)
    if (this.left.length < frames) {
      this.left = new Float32Array(frames)
      this.right = new Float32Array(frames)
    }

    const { left, right, events } = this
    left.fill(0, 0, frames)
    right.fill(0, 0, frames)
    let cursor = from
    while (events.length > 0 && events[0]!.frame < to) {
      const event = events.shift()!
      // Anything late plays now.
      const at = Math.max(cursor, event.frame)
      if (at > cursor) {
        this.renderSynths(cursor - from, at - cursor)
        cursor = at
      }

      event.run()
    }

    if (cursor < to) {
      this.renderSynths(cursor - from, to - cursor)
    }

    this.mixClicks(from, to)
    this.frame = to
    const out = new Float32Array(frames * CHANNELS)
    if (this.muted) {
      return out
    }

    for (let index = 0; index < frames; index++) {
      out[index * 2] = left[index]!
      out[index * 2 + 1] = right[index]!
    }

    return out
  }

  /**
  Frames in one arpeggiator step at the tempo now.
  */
  stepFrames(): number {
    return (
      (arpRateBeats(this.arp.settings.rate) * 60 * this.sampleRate) /
      this.arpClock.tempo()
    )
  }

  private renderSynths(offset: number, count: number): void {
    this.synth.render(this.left, this.right, offset, count)
    if (this.solo.sounding > 0) {
      this.solo.render(this.left, this.right, offset, count)
    }
  }

  private stepArp(from: number, to: number): void {
    if (!this.arpOn || !this.arp.active) {
      this.nextStep = undefined
      return
    }

    const length = this.stepFrames()
    if (this.nextStep === undefined) {
      const beat = this.arpClock.beatFrame?.(from)
      this.nextStep =
        beat === undefined
          ? from
          : beat + Math.ceil((from - beat) / length - 1e-9) * length
    }

    while (this.nextStep < to) {
      const on = Math.round(this.nextStep)
      const gate = Math.min(1, this.arp.settings.gate)
      // A tied step ends where the next begins, so the two run together.
      const off = Math.max(on + 1, Math.round(this.nextStep + gate * length))
      for (const note of this.arp.next()) {
        const midi = inMidiRange(note)
        const play = this.onArpNote?.({
          midi,
          velocity: this.arpVelocity,
          on,
          off,
        })
        if (play === false) {
          continue
        }

        this.noteOn(midi, this.arpVelocity, on, 'arp')
        this.noteOff(midi, off, 'arp')
      }

      this.nextStep += length
    }
  }

  private mixClicks(from: number, to: number): void {
    const { left, right } = this
    for (let index = this.clicks.length - 1; index >= 0; index--) {
      const click = this.clicks[index]!
      const start = Math.max(from, click.at)
      const end = Math.min(to, click.at + click.sound.length)
      for (let frame = start; frame < end; frame++) {
        const value = click.sound[frame - click.at]!
        left[frame - from]! += value
        right[frame - from]! += value
      }

      if (click.at + click.sound.length <= to) {
        this.clicks.splice(index, 1)
      }
    }
  }

  private schedule(event: Event): void {
    const { events } = this
    let index = events.length
    while (
      index > 0 &&
      (events[index - 1]!.frame > event.frame ||
        (events[index - 1]!.frame === event.frame &&
          events[index - 1]!.order > event.order))
    ) {
      index--
    }

    events.splice(index, 0, event)
  }

  private dropEvents(drop: (event: Event) => boolean): void {
    const kept = this.events.filter((event) => !drop(event))
    this.events.length = 0
    this.events.push(...kept)
  }

  /**
  Let go of a note on whichever synth `source` holds it.
  */
  private letGo(midi: number, source: NoteSource): void {
    if (this.soloHolds.of(source).has(midi)) {
      if (this.soloHolds.letGo(midi, source)) {
        this.solo.noteOff(midi)
      }

      return
    }

    if (this.holds.letGo(midi, source)) {
      this.synth.noteOff(midi)
    }
  }

  /**
  Let go of everything `source` holds, at `frame`, or now, and drop its
  waiting notes.
  */
  private releaseSource(source: NoteSource, frame?: number): void {
    this.dropEvents((event) => event.source === source)
    const holds = [...this.holds.of(source), ...this.soloHolds.of(source)]
    for (const [midi, count] of holds) {
      for (let index = 0; index < count; index++) {
        if (frame === undefined) {
          this.letGo(midi, source)
        } else {
          this.noteOff(midi, frame, source)
        }
      }
    }
  }
}
