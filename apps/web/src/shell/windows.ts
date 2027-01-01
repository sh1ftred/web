import { createDefaultLayouts, createWindowManager, type LayoutChoice, type LayoutRegistry, type ManagedWindow, type Rect, type WindowManager } from '@kernlize/core/wm';
import { DEFAULT_WINDOW_SIZE, LAYOUT_KEY, type StorageLike } from './contract';

/*
 * How the shell manages windows is decided in this file and nowhere else (D-022).
 *
 * To add a layout, register it in `createShellLayouts`. To change how windows behave altogether,
 * return your own `WindowManager` from `createShellWindowManager`: the rest of the shell only
 * draws what the manager publishes and tells it what the person did.
 */

/**
 * The window before or after the focused one in the order the bar lists them, wrapping at either
 * end; with no focused window the first for step 1 and the last for step -1 (D-093).
 *
 * @param listed - The windows as the bar lists them, in opening order.
 * @param focusedId - The window that holds focus now, or `null` when none does.
 * @param step - `1` for the next window, `-1` for the previous.
 * @returns The id to focus, or `undefined` when there is no window at all.
 * @example
 * ```ts
 * nextListedWindow([{ id: 'a' }, { id: 'b' }], 'a', 1); // 'b'
 * ```
 */
export function nextListedWindow(listed: readonly { readonly id: string }[], focusedId: string | null, step: 1 | -1): string | undefined {
  if (listed.length === 0) return undefined;
  const at = listed.findIndex((window) => window.id === focusedId);
  const index = at === -1 ? (step === 1 ? 0 : listed.length - 1) : (at + step + listed.length) % listed.length;
  return listed[index]!.id;
}

/**
 * Where a pad's window step starts from (D-093): the focused window when the shell has one,
 * and otherwise the applet window the person last worked in — the one the chord blurred on
 * the way to shell navigation, so stepping starts from where they were rather than from the
 * head of the bar's list.
 *
 * @param focusedId - The window that holds focus now, or `null` when none does.
 * @param lastApplet - The applet window the person last worked in, if any.
 * @returns The id to step from, or `null` when there is none.
 * @example
 * ```ts
 * padWindowAnchor(null, 'notes'); // 'notes' — blurred from that applet, so the next step leaves it
 * ```
 */
export function padWindowAnchor(focusedId: string | null, lastApplet: string | undefined): string | null {
  return focusedId ?? lastApplet ?? null;
}

export const TITLE_BAR_HEIGHT = 36;

/** Ids an earlier build stored under `LAYOUT_KEY`, and what each is called now. */
const RENAMED_LAYOUTS: Readonly<Record<string, string>> = { tiled: 'dwindle' };

/** The layouts the bar's layout control steps through: kernl's defaults, with 8 px between windows and none at the desktop edge. */
export function createShellLayouts(): LayoutRegistry {
  return createDefaultLayouts({ gap: 8, margin: 0 });
}

/** The layout the person last chose, by its current id. */
export function rememberedLayout(storage: StorageLike): string | undefined {
  const stored = storage.getItem(LAYOUT_KEY);
  if (stored === null) return undefined;
  return RENAMED_LAYOUTS[stored] ?? stored;
}

/** The shell's window manager: kernl's own, starting in the remembered layout and remembering the next choice. */
export function createShellWindowManager(storage: StorageLike): WindowManager {
  return createWindowManager({
    layouts: createShellLayouts(),
    layout: rememberedLayout(storage),
    windowSize: DEFAULT_WINDOW_SIZE,
    onLayout: (id) => storage.setItem(LAYOUT_KEY, id),
  });
}

/** Where the applet's frame sits: the window's rectangle, under its title bar. */
export function frameRect(rect: Rect): Rect {
  return { x: rect.x, y: rect.y + TITLE_BAR_HEIGHT, w: rect.w, h: Math.max(0, rect.h - TITLE_BAR_HEIGHT) };
}

/** The layout the bar's control switches to next: the one after the current, wrapping to the first. */
export function layoutAfter(choices: readonly LayoutChoice[], currentId: string): LayoutChoice | undefined {
  const index = choices.findIndex((choice) => choice.id === currentId);
  return choices[(index + 1) % Math.max(choices.length, 1)];
}

/**
 * The shell-drawn window Escape closes: the one the person is working in, or else the one in
 * front. A minimised window is left alone; closing what nobody can see would lose it unasked.
 */
export function panelToClose<T extends ManagedWindow>(panels: readonly T[]): T | undefined {
  const shown = panels.filter((panel) => !panel.minimised);
  return shown.find((panel) => panel.focused) ?? shown.reduce<T | undefined>((front, panel) => (front && front.z > panel.z ? front : panel), undefined);
}
