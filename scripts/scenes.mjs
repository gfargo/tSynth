/**
 The readme's screenshots, taken by tsoundkit-shots (yarn screenshots).
 Each scene: name (name.svg, or name.gif filmed frame by frame), size
 [columns, rows], args, keys ('a', 'S-a', '+a'/'-a' held with kitty, 250 ms,
 'frame:N'), and wait, start, kitty, files, sound, trim, title. See
 tSoundKit's readme for the whole list.
 */
export const APP = 'tsynth'

// Turn a setting for `frames` frames of the GIF, two turns a frame, as a
// held arrow's repeats would.
const sweep = (key, frames) =>
  Array.from({ length: frames }, () => [key, key, 40, 'frame:160']).flat()

// Let it play for `frames` frames.
const film = (frames) =>
  Array.from({ length: frames }, () => [160, 'frame:160']).flat()

// Every scene starts with no saved patches and no loop, on Warm Pad.
export const SCENES = [
  {
    name: 'tsynth-arp.gif',
    size: [80, 24],
    kitty: true,
    args: ['--tempo', '112', '--patch', 'Arp Pluck'],
    keys: [
      'frame:900',
      // The arpeggiator on, held, over a minor seventh.
      'q',
      'r',
      'c',
      'c',
      'c',
      'c',
      '+a',
      'frame:300',
      '-a',
      ...film(6),
      // Open the filter, then close it again.
      'Tab',
      'Down',
      ...sweep('Right', 10),
      ...film(4),
      ...sweep('Left', 10),
      ...film(4),
      'Escape',
      'frame:1200',
    ],
  },
  {
    name: 'tsynth-main',
    size: [80, 24],
    kitty: true,
    args: ['--tempo', '100'],
    keys: [
      // A chord held on the filter's cutoff.
      'Tab',
      'Down',
      'Right',
      'Right',
      'c',
      4300,
      '+a',
    ],
    wait: 400,
  },
  {
    name: 'tsynth-loop',
    size: [80, 24],
    kitty: true,
    args: ['--tempo', '120', '--patch', 'Pluck'],
    keys: [
      // Two bars, one note a beat, then a chord on top of the second pass.
      'Enter',
      ...Array.from({ length: 8 }, (_, index) => [
        'adgjhgda'[index],
        400,
      ]).flat(),
      'Enter',
      300,
      'c',
      '+j',
    ],
    wait: 500,
  },
  {
    name: 'tsynth-help',
    size: [100, 30],
    kitty: true,
    args: [],
    // A note first, so the app has seen a key let go.
    keys: ['a', 'S-/'],
    wait: 300,
  },
]
