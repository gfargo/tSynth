import { EventEmitter } from 'node:events'
import { render as renderInk } from 'ink'
import type React from 'react'

/*
Drawing the app in a window of a known size, as the tests do, so a frame
never depends on the terminal the tests run in.
*/

export const delay = async (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })

/**
The frame's text without its colours and styles.
*/
export const strip = (text = '') =>
  text
    .split(String.fromCodePoint(27))
    .map((part, index) =>
      index === 0 ? part : part.slice(part.indexOf('m') + 1)
    )
    .join('')

/**
`element` drawn in a window `columns` wide and `rows` tall.
*/
export const renderSized = (
  element: React.ReactElement,
  columns: number,
  rows: number
) => {
  const frames: string[] = []
  const stdout = Object.assign(new EventEmitter(), {
    columns,
    rows,
    write(frame: string) {
      frames.push(frame)
    },
  })
  const stdin = Object.assign(new EventEmitter(), {
    // eslint-disable-next-line @typescript-eslint/naming-convention
    isTTY: true,
    // Ink reads until it gets null.
    // eslint-disable-next-line @typescript-eslint/no-restricted-types
    data: null as string | null,
    setEncoding() {
      // Nothing to set.
    },
    setRawMode() {
      // Nothing to set.
    },
    resume() {
      // Nothing to resume.
    },
    pause() {
      // Nothing to pause.
    },
    ref() {
      // Nothing to hold.
    },
    unref() {
      // Nothing to let go.
    },
    read() {
      const { data } = stdin
      stdin.data = null
      return data
    },
    write(data: string) {
      stdin.data = data
      stdin.emit('readable')
      stdin.emit('data', data)
    },
  })
  const instance = renderInk(element, {
    stdout: stdout as unknown as NodeJS.WriteStream,
    stderr: stdout as unknown as NodeJS.WriteStream,
    stdin: stdin as unknown as NodeJS.ReadStream,
    debug: true,
    exitOnCtrlC: false,
    patchConsole: false,
  })
  return {
    /**
    The last frame drawn, without colours.
    */
    frame: () => strip(frames.at(-1)),
    lastFrame: () => frames.at(-1),
    stdin,
    unmount() {
      instance.unmount()
    },
  }
}

/**
Whether `check` comes true within `ms`, polling, for frames that a busy
machine draws late.
*/
export const eventually = async (
  check: () => boolean,
  ms = 2000
): Promise<boolean> => {
  for (let waited = 0; waited < ms; waited += 10) {
    if (check()) {
      return true
    }

    // eslint-disable-next-line no-await-in-loop
    await delay(10)
  }

  return check()
}
