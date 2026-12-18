import { CHANNELS, SynthEngine } from '../engine.js'
import { SynthMachine, type SynthMachineOptions } from '../machine.js'
import { defaultState, type SynthState } from '../state.js'

export const RATE = 8000

/**
An output with no sound whose clock moves only when a test renders: the
frame heard is the frame rendered last, with no latency.
*/
export class FakeOutput {
  /**
  Everything rendered, mixed to one channel.
  */
  heard: number[] = []

  constructor(readonly engine: SynthEngine) {
    engine.heardFrame = () => engine.frame
  }

  playFrame(): number {
    return this.engine.frame
  }

  /**
  Render `seconds` of audio, in small blocks as a player would ask.
  */
  advance(seconds: number, block = 128): void {
    let frames = Math.round(seconds * this.engine.sampleRate)
    while (frames > 0) {
      const count = Math.min(block, frames)
      const audio = this.engine.render(count)
      for (let index = 0; index < count; index++) {
        this.heard.push(audio[index * CHANNELS]!)
      }

      frames -= count
    }
  }

  /**
  The loudest sample heard since `from`.
  */
  peak(from = 0): number {
    let peak = 0
    for (let index = from; index < this.heard.length; index++) {
      peak = Math.max(peak, Math.abs(this.heard[index]!))
    }

    return peak
  }
}

/**
A machine on a fake output.
*/
export const makeMachine = (
  state: SynthState = defaultState(),
  options: Partial<SynthMachineOptions> = {}
) => {
  const engine = new SynthEngine(RATE, state.patch, state.arp)
  const output = new FakeOutput(engine)
  const saved: SynthState[] = []
  const machine = new SynthMachine({
    engine,
    output,
    state,
    onStateChange(next) {
      saved.push(next)
    },
    ...options,
  })
  return { machine, engine, output, saved }
}

/**
A clock for "press again" questions that moves only when a test says so.
*/
export class FakeClock {
  time = 0
  private timers: Array<{ at: number; run: () => void; id: number }> = []
  private nextId = 1

  readonly options = {
    now: () => this.time,
    setTimer: (run: () => void, ms: number) => {
      const id = this.nextId++
      this.timers.push({ at: this.time + ms, run, id })
      return id as unknown as ReturnType<typeof setTimeout>
    },
    clearTimer: (timer: ReturnType<typeof setTimeout>) => {
      this.timers = this.timers.filter(
        (each) => each.id !== (timer as unknown as number)
      )
    },
  }

  /**
  Move on `ms`, running the timers that come due.
  */
  tick(ms: number): void {
    this.time += ms
    for (;;) {
      const due = this.timers
        .filter((each) => each.at <= this.time)
        .toSorted((a, b) => a.at - b.at)[0]
      if (due === undefined) {
        return
      }

      this.timers = this.timers.filter((each) => each !== due)
      due.run()
    }
  }
}
