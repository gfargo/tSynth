import { copyTitle } from '@gfargo/tsoundkit/copies'
import type { LooperState } from '@gfargo/tsoundkit/looper'
import { appScreen, type MidiShow } from '@gfargo/tsoundkit/midi-input'

/**
What a controller with a screen shows of the synth.
*/
export const controllerShow = ({
  loop,
  muted,
  patch,
  loops = [],
}: {
  /**
  The looper's state. Undefined without one.
  */
  readonly loop: LooperState | undefined
  readonly muted: boolean
  readonly patch: string
  /**
  Which loop it is, and how many layers it has.
  */
  readonly loops?: readonly string[]
}): MidiShow => ({
  screen: appScreen(copyTitle('tSynth'), {
    recording: loop === 'first' || loop === 'overdub',
    playing: loop === 'playing',
    muted,
    idle: loop === 'armed' ? 'ready to record' : patch,
  }),
  picked: [patch, ...loops],
})
