import type { MidiGroup, MidiInputEvent } from '@gfargo/tsoundkit/midi-input'
import { patchParam, type PatchKey } from '@gfargo/tsoundkit/patches'

/**
The parts of a MIDI controller that play tSynth, unless the `midi` setting
names others: drum pads would sound as low synth notes. A fader is the
volume, which `followJam` sees to.
*/
export const MIDI_PARTS: readonly MidiGroup[] = [
  'keys',
  'knobs',
  'faders',
  'buttons',
]

/**
How far the pitch wheel bends, each way, in semitones: what most synths do.
*/
export const BEND_RANGE = 2

/**
What a known controller's knobs turn, from the left.
*/
export const KNOBS: readonly PatchKey[] = [
  'cutoff',
  'resonance',
  'envAmount',
  'attack',
  'release',
  'lfoRate',
  'lfoFilter',
  'volume',
]

/**
What the controllers MIDI sets aside for a sound turn, on a device whose
knobs aren't known.
*/
const STANDARD_CONTROLS: Partial<Record<number, PatchKey>> = {
  71: 'resonance',
  72: 'release',
  73: 'attack',
  74: 'cutoff',
}

/**
A patch setting turned to a place of its own.
*/
export type KnobTurn = { readonly key: PatchKey; readonly value: number }

/**
What turning a control does, or undefined for nothing. A knob that is known
goes by its place, not its number: what one keyboard's first fader sends is
resonance on another.
*/
export const knobTurn = ({
  control,
  controller,
  value,
}: Extract<MidiInputEvent, { type: 'control' }>): KnobTurn | undefined => {
  const key =
    control === undefined
      ? STANDARD_CONTROLS[controller]
      : control.kind === 'knob' && control.number !== undefined
        ? KNOBS[control.number - 1]
        : undefined
  return key === undefined ? undefined : { key, value: knobValue(key, value) }
}

/**
Where a knob at `position`, 0 to 127, puts a setting. One that goes both
ways is at 0 with the knob in the middle, which MIDI has at 64.
*/
const knobValue = (key: PatchKey, position: number): number => {
  const param = patchParam(key)
  if (param.kind !== 'number') {
    throw new TypeError(`${key} can't be turned by a knob`)
  }

  const { min, max } = param
  const value =
    min < 0
      ? position < 64
        ? min * (1 - position / 64)
        : max * ((position - 64) / 63)
      : min + (max - min) * (position / 127)
  return Math.round(value * 1000) / 1000
}
