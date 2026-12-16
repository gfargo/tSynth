/**
The colours tSynth draws with, for a dark background. Each app has one
colour of its own for its name and keys: tSynth's is blue.
*/
export const COLORS = {
  brand: 'blueBright',
  accent: 'yellowBright',
  playhead: 'greenBright',
  record: 'red',
  bar: 'blue',
  held: 'cyanBright',
  sounding: 'blueBright',
  /**
  The wait for the shared bar, yellow as in every app.
  */
  wait: 'yellow',
} as const
