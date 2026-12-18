import { color, ink, type ThemeToken } from '@gfargo/tsoundkit/theme'

/**
The colours tSynth draws with, in the theme picked at start (tSoundKit's
`setTheme`): the shared tokens where one fits, and tSynth's own blue for its
name and keys. Read at draw time, so the theme can be set before the first
frame. Under NO_COLOR each is undefined.
*/
export const COLORS = {
  get brand() {
    return ink('blueBright')
  },
  get accent() {
    return color('accent')
  },
  get playhead() {
    return color('playing')
  },
  get record() {
    return color('record')
  },
  get muted() {
    return color('muted')
  },
  get bar() {
    return ink('blue')
  },
  get held() {
    return ink('cyanBright')
  },
  get sounding() {
    return ink('blueBright')
  },
  /**
  The wait for the shared bar, yellow as in every app.
  */
  get wait() {
    return color('wait')
  },
}

/**
The shared token for a header part, so the header line draws it in the
theme's colour.
*/
export const TOKENS = {
  record: 'record',
  playing: 'playing',
  wait: 'wait',
  muted: 'muted',
  accent: 'accent',
} as const satisfies Record<string, ThemeToken>
