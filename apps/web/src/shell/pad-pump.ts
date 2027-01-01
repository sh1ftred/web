import { createShellPadReader, type ShellPadCommand, type ShellPadMode } from '@kernlize/modules/gamepad';
import type { GamepadPadSample } from '@kehto/services';

/** What the shell's pad pump reads, when it wakes, and where its commands go (D-093). */
export interface PadPumpDeps {
  /** The page's native reader, as `navigator.getGamepads` gives it. */
  readonly read: () => readonly (GamepadPadSample | null)[];
  /** Whether an applet holds the pad, or the shell itself does. */
  readonly mode: () => ShellPadMode;
  /** Milliseconds since any fixed origin; only differences matter. */
  readonly now: () => number;
  readonly schedule: (frame: () => void) => number;
  readonly cancel: (handle: number) => void;
  /** Be told when the browser reports a controller plugged in or unplugged; returns the unsubscribe. */
  readonly watch: (changed: () => void) => () => void;
  readonly run: (command: ShellPadCommand) => void;
}

/** A pad pump that reads controller frames only while a pad is connected. */
export interface PadPump {
  /** Start watching for a controller and reading frames; returns the stop. */
  start(): () => void;
}

/**
 * Pump the shell's controller reading, frame by frame, while a pad is connected (D-093).
 *
 * A frame with no connected pad stops the pump: the page does not read an animation frame per
 * tick for a desk with no controller on it. The browser's connection events wake it again, and
 * while it reads, each frame's recognised commands go to `run`. The stop cancels a frame that
 * is waiting; calling it twice, or before a pad ever connected, is harmless.
 *
 * @param deps - The reader, the clock, the frame scheduler and the connection watch.
 * @returns The pump; `start` returns its own stop.
 * @example
 * ```ts
 * const pump = createPadPump({
 *   read: () => navigator.getGamepads(),
 *   mode: () => 'shell',
 *   now: () => performance.now(),
 *   schedule: (frame) => requestAnimationFrame(frame),
 *   cancel: (handle) => cancelAnimationFrame(handle),
 *   watch: (changed) => listenForGamepadEvents(window, changed),
 *   run: (command) => runPadCommand(command, targets),
 * });
 * const stop = pump.start();
 * ```
 */
export function createPadPump(deps: PadPumpDeps): PadPump {
  const reader = createShellPadReader();
  let frame: number | null = null;

  const tick = (): void => {
    frame = null;
    const samples = deps.read();
    if (!samples.some((sample) => sample?.connected === true)) return;
    for (const command of reader.read(samples, { mode: deps.mode(), now: deps.now() })) deps.run(command);
    frame = deps.schedule(tick);
  };

  const wake = (): void => {
    if (frame === null) frame = deps.schedule(tick);
  };

  return {
    start() {
      const stopWatching = deps.watch(wake);
      wake();
      return () => {
        stopWatching();
        if (frame === null) return;
        deps.cancel(frame);
        frame = null;
      };
    },
  };
}
