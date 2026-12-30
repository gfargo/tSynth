import type { LooperState } from '@gfargo/tsoundkit/looper'
import { appScreen, type MidiShow } from '@gfargo/tsoundkit/midi-input'

/**
What a controller with a screen shows of the synth.
*/
export const controllerShow = ({
  loop,
  muted,
  patch,
}: {
  /**
  The looper's state. Undefined without one.
  */
  readonly loop: LooperState | undefined
  readonly muted: boolean
  readonly patch: string
}): MidiShow => ({
  screen: appScreen('tSynth', {
    recording: loop === 'first' || loop === 'overdub',
    playing: loop === 'playing',
    muted,
    idle: loop === 'armed' ? 'ready to record' : patch,
  }),
  picked: patch,
})
