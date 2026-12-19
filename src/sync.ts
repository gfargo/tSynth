import {
  LoopSync,
  MAX_TEMPO,
  MIN_TEMPO,
  type BeatLink,
  type FrameClock,
  type Looper,
} from '@gfargo/tsoundkit/looper'
import {
  heardShift,
  joinSync,
  SyncFollower,
  type HeardClock,
} from '@gfargo/tsoundkit/sync'

/**
The name tSynth goes by among the other apps.
*/
export const SYNC_APP = 'tsynth'

/**
Join tPiano, tDrums, tBass or tBand (`--sync`). Rejects if it can't link.
*/
export const joinOthers = async (tempo: number): Promise<SynthLink> =>
  joinSync({ app: SYNC_APP, tempo, beatsPerBar: 4 })

/**
When the output's frames are heard on the link's clock: the stream plays
frame f at f / rate on its own clock, heard its delay later.
*/
export const streamClock = (
  link: { readonly now: number },
  stream: HeardClock,
  sampleRate: number
): FrameClock => ({
  heardAt: (frame) => frame / sampleRate + heardShift(link, stream),
  frameHeardAt: (time) => (time - heardShift(link, stream)) * sampleRate,
})

/**
A link to the other apps, with the clock the beat is on.
*/
export type SynthLink = BeatLink & { readonly now: number }

export type SynthSyncOptions = {
  link: SynthLink
  clock: FrameClock
  looper: Looper
  /**
  Something worth a line on screen: a tempo change, an app joining.
  */
  say: (message: string) => void
  /**
  The others' tempo is out of reach: shown until `resolve`. `say` when not
  given.
  */
  problem?: (message: string) => void
  resolve?: () => void
  /**
  The status changed: redraw.
  */
  changed: () => void
}

/**
Keeps tSynth's loop and arpeggiator on the other apps' beat (`--sync`):
the loop starts on their bars, and a tempo change on either side reaches
the other. tSoundKit's `SyncFollower` takes the tempo and words the news
and the status; `LoopSync` lines the loop up with the bars.
*/
export class SynthSync {
  readonly link: SynthLink
  private readonly follower: SyncFollower
  private readonly loopSync: LoopSync

  constructor({
    link,
    clock,
    looper,
    say,
    problem,
    resolve,
    changed,
  }: SynthSyncOptions) {
    this.link = link
    // First, so the tempo it takes is the one `LoopSync` finds.
    this.follower = new SyncFollower(link, {
      self: SYNC_APP,
      name: 'tSynth',
      appTempo() {
        return looper.tempo
      },
      setTempo(tempo) {
        looper.followTempo(tempo)
      },
      range: { min: MIN_TEMPO, max: MAX_TEMPO },
      say,
      problem,
      resolve,
      changed,
    })
    this.loopSync = new LoopSync({ link, clock, looper })
  }

  /**
  Whether tSynth can play at the others' tempo.
  */
  get inTime(): boolean {
    return this.follower.inTime
  }

  /**
  How tSynth is linked, in the most words that fit in `room` columns.
  */
  status(room: number): string {
    return this.follower.status(room)
  }

  close(): void {
    this.loopSync.dispose()
    this.follower.close()
  }
}
