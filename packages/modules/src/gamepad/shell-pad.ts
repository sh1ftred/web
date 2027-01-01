import type { GamepadPadSample } from '@kehto/services';

/** What a controller asks the shell itself to do (D-093). */
export type ShellPadCommand = 'toggle-shell' | 'next' | 'previous' | 'activate' | 'dismiss' | 'launcher' | 'window-next' | 'window-previous';

/** Whether the person is working in an applet or in the shell itself. */
export type ShellPadMode = 'applet' | 'shell';

/** One frame of navigation: who holds the pad, and when the frame was read. */
export interface ShellPadFrame {
  /** `applet` while an applet window holds focus and no dialog is open; `shell` otherwise. */
  readonly mode: ShellPadMode;
  /** Milliseconds since any fixed origin; only differences matter. */
  readonly now: number;
}

/**
 * Reads controller frames into the shell's own commands.
 *
 * Only the first connected pad in the standard mapping is read: any other layout is the
 * browser's description of a device the shell cannot assume the shape of.
 */
export interface ShellPadReader {
  /**
   * The commands this frame asks for, in order. A frame that toggles the shell asks for
   * nothing else, so a held direction or button never spills into the mode it just left.
   * @param samples - The page's native controller reading, as `navigator.getGamepads` returns it.
   * @param frame - Who holds the pad and when this frame was read.
   * @returns The commands for this frame, empty when the pad asked for nothing.
   */
  read(samples: readonly (GamepadPadSample | null)[], frame: ShellPadFrame): readonly ShellPadCommand[];
}

type Direction = 'up' | 'down' | 'left' | 'right';

/** Standard-mapping button numbers the shell reads, as the Gamepad API orders them. */
const BUTTON = { activate: 0, dismiss: 1, windowPrevious: 4, windowNext: 5, select: 8, start: 9, up: 12, down: 13, left: 14, right: 15, guide: 16 } as const;

/** How long Select and Start are held together before the chord counts as the shell's. */
const SHELL_PAD_CHORD_MS = 300;

const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 120;
const STICK_DEADZONE = 0.5;

const STEP: Readonly<Record<Direction, ShellPadCommand>> = { up: 'previous', down: 'next', left: 'previous', right: 'next' };

function isDown(sample: GamepadPadSample, button: number): boolean {
  return sample.buttons[button]?.pressed === true;
}

function pressedButtons(sample: GamepadPadSample): ReadonlySet<number> {
  const pressed = new Set<number>();
  for (const [index, button] of sample.buttons.entries()) if (button.pressed) pressed.add(index);
  return pressed;
}

/** The first connected pad in the standard mapping; a pad elsewhere or disconnected is not the shell's. */
function standardPad(samples: readonly (GamepadPadSample | null)[]): GamepadPadSample | undefined {
  return samples.find((sample): sample is GamepadPadSample => sample !== null && sample.connected && sample.mapping === 'standard');
}

function stickDirection(sample: GamepadPadSample): Direction | null {
  const x = sample.axes[0] ?? 0;
  const y = sample.axes[1] ?? 0;
  if (Math.abs(x) <= STICK_DEADZONE && Math.abs(y) <= STICK_DEADZONE) return null;
  if (Math.abs(x) >= Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

function directionOf(sample: GamepadPadSample): Direction | null {
  if (isDown(sample, BUTTON.up)) return 'up';
  if (isDown(sample, BUTTON.down)) return 'down';
  if (isDown(sample, BUTTON.left)) return 'left';
  if (isDown(sample, BUTTON.right)) return 'right';
  return stickDirection(sample);
}

/**
 * Create a reader for a controller driving the shell (D-093).
 *
 * The shell's reserved triggers are the Guide button and Select and Start held together;
 * both toggle shell navigation from an applet and back. In shell mode the d-pad and left
 * stick step focus (the first press at once, a held direction after 400 ms and again every
 * 120 ms), A activates, B dismisses, Start opens the launcher, and the shoulders step
 * through the windows. While an applet holds the pad no command but the toggle is produced.
 *
 * @returns A reader that remembers the previous frame and the repeat and chord timers.
 * @example
 * ```ts
 * const reader = createShellPadReader();
 * reader.read(navigator.getGamepads(), { mode: 'shell', now: performance.now() }); // ['next', …]
 * ```
 */
export function createShellPadReader(): ShellPadReader {
  let previous: ReadonlySet<number> = new Set();
  let direction: Direction | null = null;
  let repeatAt = 0;
  let chordStartedAt: number | null = null;
  let chordFired = false;

  /** The toggle commands: Guide on its press, or Select and Start held for the chord's time. */
  const toggles = (pressed: ReadonlySet<number>, now: number): ShellPadCommand[] => {
    const commands: ShellPadCommand[] = [];
    const chord = pressed.has(BUTTON.select) && pressed.has(BUTTON.start);
    if (!chord) {
      chordStartedAt = null;
      chordFired = false;
    } else {
      chordStartedAt ??= now;
      if (!chordFired && now - chordStartedAt >= SHELL_PAD_CHORD_MS) {
        chordFired = true;
        commands.push('toggle-shell');
      }
    }
    if (pressed.has(BUTTON.guide) && !previous.has(BUTTON.guide)) commands.push('toggle-shell');
    return commands;
  };

  /** The direction this frame moves focus, on its press and on each repeat while held. */
  const movement = (move: Direction | null, now: number): ShellPadCommand | undefined => {
    if (move === null) {
      direction = null;
      return undefined;
    }
    if (move !== direction) {
      direction = move;
      repeatAt = now + REPEAT_DELAY_MS;
      return STEP[move];
    }
    if (now < repeatAt) return undefined;
    repeatAt = now + REPEAT_INTERVAL_MS;
    return STEP[move];
  };

  const navigation = (sample: GamepadPadSample, pressed: ReadonlySet<number>, edge: (button: number) => boolean, now: number, commands: ShellPadCommand[]): void => {
    const step = movement(directionOf(sample), now);
    if (step) commands.push(step);
    if (edge(BUTTON.activate)) commands.push('activate');
    if (edge(BUTTON.dismiss)) commands.push('dismiss');
    // Start held with Select is the chord, not the launcher.
    if (edge(BUTTON.start) && !pressed.has(BUTTON.select)) commands.push('launcher');
    if (edge(BUTTON.windowNext)) commands.push('window-next');
    if (edge(BUTTON.windowPrevious)) commands.push('window-previous');
  };

  return {
    read(samples, { mode, now }) {
      const sample = standardPad(samples);
      if (!sample) return [];
      const pressed = pressedButtons(sample);
      const commands = toggles(pressed, now);
      const edge = (button: number): boolean => pressed.has(button) && !previous.has(button);
      if (mode === 'shell' && commands.length === 0) navigation(sample, pressed, edge, now, commands);
      else direction = null;
      previous = pressed;
      return commands;
    },
  };
}

/**
 * Hide the shell's reserved controls from the snapshot an applet receives (D-093).
 *
 * The Guide button, and Select and Start while both are pressed, are the shell's own: an
 * applet never sees them pressed, so it cannot bind the trigger that hands the pad back to
 * the person. Pads in another mapping are passed through as the browser gives them, because
 * the shell does not read their buttons either.
 *
 * @param samples - The native controller reading about to become an applet's snapshot.
 * @returns The same slots with the reserved buttons delivered as unpressed.
 * @example
 * ```ts
 * maskShellControls(navigator.getGamepads()); // the Guide press is delivered as resting
 * ```
 */
export function maskShellControls(samples: readonly (GamepadPadSample | null)[]): readonly (GamepadPadSample | null)[] {
  return samples.map((sample) => {
    if (sample === null || sample.mapping !== 'standard') return sample;
    const chord = isDown(sample, BUTTON.select) && isDown(sample, BUTTON.start);
    if (!isDown(sample, BUTTON.guide) && !chord) return sample;
    // A browser's Gamepad is an interface object whose fields are prototype getters, so a
    // spread copies nothing: every field is read out by name (D-093).
    return {
      index: sample.index,
      id: sample.id,
      mapping: sample.mapping,
      connected: sample.connected,
      timestamp: sample.timestamp,
      axes: sample.axes,
      buttons: sample.buttons.map((button, index) => {
        const reserved = index === BUTTON.guide || (chord && (index === BUTTON.select || index === BUTTON.start));
        return reserved ? { value: 0, pressed: false, touched: false } : button;
      }),
    };
  });
}
