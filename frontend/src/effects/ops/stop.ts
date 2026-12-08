/**
 * Lets a long render be stopped partway, for example when a newer preview
 * makes it pointless. Effects and helpers call `checkStop()` once per row
 * (or similar small unit) of their long loops; it throws RenderStopped once
 * the engine has asked the current render to stop. Outside `runStoppable`
 * it does nothing, so effects work the same in tests and other callers.
 */

/** Thrown out of a render that was asked to stop. Not an error to show the user. */
export class RenderStopped extends Error {
  constructor() {
    super('Render stopped.')
    this.name = 'RenderStopped'
  }
}

const never = () => false
let shouldStop: () => boolean = never

/** Run `fn`, letting `checkStop()` inside it throw once `stop()` returns true. */
export function runStoppable<T>(stop: () => boolean, fn: () => T): T {
  const previous = shouldStop
  shouldStop = stop
  try {
    return fn()
  } finally {
    shouldStop = previous
  }
}

/** Throw RenderStopped if the current render has been asked to stop. Cheap enough to call per row. */
export function checkStop(): void {
  if (shouldStop()) throw new RenderStopped()
}

export function isRenderStopped(err: unknown): boolean {
  return err instanceof RenderStopped || (err instanceof Error && err.name === 'RenderStopped')
}
