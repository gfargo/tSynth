import React from 'react'
import { noteName } from '@gfargo/tsoundkit/instrument'
import { PianoRoll } from '@gfargo/tsoundkit/piano-roll'
import { PLAIN_VELOCITY, type SynthMachine } from '../machine.js'

type NoteRollProps = {
  readonly machine: SynthMachine
  readonly width: number
  readonly height: number
}

/**
The loop's notes, in the panel's place while they are edited, with the one
picked standing out.
*/
export default function NoteRoll({ machine, width, height }: NoteRollProps) {
  const { looper, editor } = machine
  return (
    <PianoRoll
      notes={editor.markPicked(looper.drawnNotes()).map((note) => ({
        row: note.midi,
        tick: note.tick,
        length: note.length,
        accent: note.velocity > PLAIN_VELOCITY,
        newest: note.newest,
        ...(note.picked === true && { picked: true }),
      }))}
      label={({ low }) => noteName(low)}
      span={{ lowest: 0, highest: 127 }}
      loopTicks={looper.loopTicks}
      position={looper.running ? looper.position() : undefined}
      quantize={looper.quantize}
      width={width}
      height={height}
      beatsPerBar={looper.beatsPerBar}
    />
  )
}
