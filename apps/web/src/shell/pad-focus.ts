/** The controls the shell counts as focusable: every surface the keyboard already reaches (D-084). */
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The parts of a control the pad's navigation touches; a DOM element has all of them. */
export interface PadFocusTarget {
  readonly offsetParent: unknown;
  focus(): void;
  click?(): void;
}

/** Where the pad looks for the shell's focusable controls: the page's body, or a fake in a test. */
export interface PadFocusScope {
  querySelectorAll(selector: string): Iterable<PadFocusTarget>;
}

/** The shell's controls the person can reach right now, in document order; a hidden control is left out. */
export function visibleFocusables(scope: PadFocusScope): PadFocusTarget[] {
  return [...scope.querySelectorAll(FOCUSABLE)].filter((element) => element.offsetParent !== null);
}

/**
 * Move the shell's focus one control forward or back, wrapping at either end (D-093).
 *
 * With no focusable control in the scope nothing moves. A control that is not in the list,
 * such as the shell root holding focus as shell navigation starts, steps onto the first
 * control going forward and the last going back.
 *
 * @param scope - Where the shell's controls are, and nothing outside it.
 * @param current - The element that holds focus now, or `null`.
 * @param step - `1` for the next control, `-1` for the previous.
 * @example
 * ```ts
 * stepFocus(document.body as unknown as PadFocusScope, document.activeElement as unknown as PadFocusTarget | null, 1);
 * ```
 */
export function stepFocus(scope: PadFocusScope, current: PadFocusTarget | null, step: 1 | -1): void {
  const items = visibleFocusables(scope);
  if (items.length === 0) return;
  const at = current === null ? -1 : items.indexOf(current);
  const next = at === -1 ? (step === 1 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
  items[next]!.focus();
}

/**
 * Press the focused control, as the pad's A button does in shell navigation (D-093).
 *
 * @param target - The element that holds focus, or `null` when the shell root does.
 * @returns Whether a control was there to press and was clicked.
 * @example
 * ```ts
 * activateFocused(document.activeElement as unknown as PadFocusTarget | null); // true for a button
 * ```
 */
export function activateFocused(target: PadFocusTarget | null): boolean {
  if (target === null || typeof target.click !== 'function') return false;
  target.click();
  return true;
}
