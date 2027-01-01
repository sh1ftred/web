import type { ShellPadCommand } from '@kernlize/modules/gamepad';

/** The shell's own acts, as the pad's commands call them (D-093). */
export interface PadCommandTargets {
  /** Whether the shell itself holds the person's attention: no applet window focused, or a dialog is open. */
  readonly inShell: () => boolean;
  /** Stop reporting the focused applet to the guard; every applet receives the neutral snapshot. */
  readonly enterShell: () => void;
  /** Give the pad back to the applet window the person last worked in. */
  readonly leaveShell: () => void;
  /** Move focus through the shell's controls. */
  readonly moveFocus: (step: 1 | -1) => void;
  /** Press the focused control. */
  readonly activate: () => void;
  /** Close the topmost thing the shell has open, as Escape does. */
  readonly dismiss: () => void;
  /** Open the launcher, as Alt+/ does. */
  readonly launcher: () => void;
  /** Bring the next or previous window in the bar to the front. */
  readonly stepWindow: (step: 1 | -1) => void;
}

/**
 * Carry out one pad command as the shell's own act (D-093).
 *
 * The toggle is the only command with a question of its own: it enters shell navigation when
 * an applet holds the pad and leaves it when the shell does, so the same trigger gives the pad
 * back from either side.
 *
 * @param command - What the pad reader recognised.
 * @param targets - The shell's own actions.
 * @example
 * ```ts
 * runPadCommand('next', targets); // moves focus to the shell's next control
 * ```
 */
export function runPadCommand(command: ShellPadCommand, targets: PadCommandTargets): void {
  if (command === 'toggle-shell') {
    if (targets.inShell()) targets.leaveShell();
    else targets.enterShell();
    return;
  }
  if (command === 'next') return targets.moveFocus(1);
  if (command === 'previous') return targets.moveFocus(-1);
  if (command === 'activate') return targets.activate();
  if (command === 'dismiss') return targets.dismiss();
  if (command === 'launcher') return targets.launcher();
  if (command === 'window-next') return targets.stepWindow(1);
  return targets.stepWindow(-1);
}
