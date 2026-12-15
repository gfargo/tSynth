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
  syncStatus,
  type HeardClock,
} from '@gfargo/tsoundkit/sync'

/**
The name tSynth goes by among the other apps.
*/
export const SYNC_APP = 'tsynth'

/**
Join tPiano, tDrums, tBass or tBand (`--sync`). Rejects if it can't link.
*/
export const joinOthers = async (
  tempo: number
): Promise<BeatLink & { readonly now: number }> =>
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

export type SynthSyncOptions = {
  link: BeatLink
  clock: FrameClock
  looper: Looper
  /**
  Something worth a line on screen: a tempo change, an app joining.
  */
  say: (message: string) => void
  /**
  The status changed: redraw.
  */
  changed: () => void
}

/**
Keeps tSynth's loop and arpeggiator on the other apps' beat (`--sync`):
the loop starts on their bars, and a tempo change on either side reaches
the other.
*/
export class SynthSync {
  readonly link: BeatLink
  private readonly loopSync: LoopSync
  private readonly stopListening: () => void
  private apps: string[]

  constructor({ link, clock, looper, say, changed }: SynthSyncOptions) {
    this.link = link
    this.apps = [...link.apps]
    this.loopSync = new LoopSync({
      link,
      clock,
      looper,
      onTempo(tempo, app) {
        if (app !== undefined) {
          say(`${app} set the tempo to ${Math.round(tempo)}`)
        }
      },
    })
    this.stopListening = link.onChange(({ reason }) => {
      if (reason === 'leader' && link.role === 'leader') {
        say('The leader quit, so tSynth leads now')
      } else if (reason === 'apps') {
        const news = appsNews(others(this.apps), others(link.apps))
        if (news !== undefined) {
          say(news)
        }
      }

      this.apps = [...link.apps]
      changed()
    })
  }

  /**
  Whether tSynth can play at the others' tempo.
  */
  get inTime(): boolean {
    const { tempo } = this.link.grid
    return tempo >= MIN_TEMPO && tempo <= MAX_TEMPO
  }

  /**
  How tSynth is linked, in the most words that fit in `room` columns.
  */
  status(room: number): string {
    const { role, apps } = this.link
    return syncStatus({ role, apps: [...apps] }, { inTime: this.inTime, room })
  }

  close(): void {
    this.stopListening()
    this.loopSync.dispose()
    this.link.close()
  }
}

/**
The other apps: every one linked but this one, in order.
*/
const others = (apps: readonly string[]): string[] => {
  const rest = [...apps]
  const self = rest.indexOf(SYNC_APP)
  if (self !== -1) {
    rest.splice(self, 1)
  }

  return rest
}

/**
Who joined or left, from the lists before and after.
*/
export const appsNews = (
  before: readonly string[],
  after: readonly string[]
): string | undefined => {
  const left = [...before]
  const joined: string[] = []
  for (const app of after) {
    const index = left.indexOf(app)
    if (index === -1) {
      joined.push(app)
    } else {
      left.splice(index, 1)
    }
  }

  if (joined.length > 0) {
    return `${joined.join(', ')} joined in time`
  }

  if (left.length > 0) {
    return `${left.join(', ')} left`
  }

  return undefined
}
