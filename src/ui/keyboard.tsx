import React from 'react'
import { Box, Text } from '@gfargo/tsoundkit/ink'
import { KEY_OFFSETS, midiForKey } from '../keys.js'
import { COLORS } from './theme.js'

/**
The note keys along the middle row, low to high, and the black keys
above them: each black key follows the white key a semitone below it.
*/
const WHITE = Object.keys(KEY_OFFSETS).filter((char) =>
  [0, 2, 4, 5, 7, 9, 11].includes(KEY_OFFSETS[char]! % 12)
)
const BLACK_AFTER = new Map(
  Object.keys(KEY_OFFSETS)
    .filter((char) => !WHITE.includes(char))
    .map((char) => {
      const below = WHITE.find(
        (white) => KEY_OFFSETS[white] === KEY_OFFSETS[char]! - 1
      )!
      return [below, char] as const
    })
)

/**
How wide the keyboard is drawn.
*/
export const KEYBOARD_WIDTH = 2 + WHITE.length * 3

type KeyLook = 'held' | 'sounding' | 'idle'

export type KeyboardProps = {
  readonly octave: number
  /**
  Notes the keys (or the arpeggiator) hold.
  */
  readonly held: readonly number[]
  /**
  Notes sounding now.
  */
  readonly sounding: readonly number[]
}

/**
The letters that play, laid out like a piano's keys, lit while their notes
sound: reverse for a note you hold, colour for one still sounding.
*/
export default function Keyboard({ octave, held, sounding }: KeyboardProps) {
  const look = (char: string): KeyLook => {
    const midi = midiForKey(char, octave)
    if (midi === undefined) {
      return 'idle'
    }

    if (held.includes(midi)) {
      return 'held'
    }

    return sounding.includes(midi) ? 'sounding' : 'idle'
  }

  return (
    <Box flexDirection="column">
      <Text>
        {'  '}
        {WHITE.map((white) => {
          const black = BLACK_AFTER.get(white)
          return (
            <Text key={white}>
              {black === undefined ? (
                '  '
              ) : (
                <KeyCell text={`${black.toUpperCase()} `} look={look(black)} />
              )}{' '}
            </Text>
          )
        })}
      </Text>
      <Text>
        {WHITE.map((white) => (
          <KeyCell
            key={white}
            text={` ${white.toUpperCase()} `}
            look={look(white)}
          />
        ))}
      </Text>
    </Box>
  )
}

function KeyCell({
  text,
  look,
}: {
  readonly text: string
  readonly look: KeyLook
}) {
  if (look === 'held') {
    return (
      <Text inverse bold color={COLORS.held}>
        {text}
      </Text>
    )
  }

  if (look === 'sounding') {
    return (
      <Text bold underline color={COLORS.sounding}>
        {text}
      </Text>
    )
  }

  return <Text dimColor>{text}</Text>
}
