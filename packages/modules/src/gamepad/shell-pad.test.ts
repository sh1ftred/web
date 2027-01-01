import { describe, expect, it } from 'vitest';
import type { GamepadPadSample } from '@kehto/services';
import { createShellPadReader, maskShellControls, type ShellPadMode } from './shell-pad.js';

const A = 0;
const B = 1;
const LB = 4;
const RB = 5;
const SELECT = 8;
const START = 9;
const UP = 12;
const DOWN = 13;
const LEFT = 14;
const RIGHT = 15;
const GUIDE = 16;

function pad(pressed: readonly number[] = [], axes: readonly number[] = [0, 0, 0, 0], overrides: Partial<GamepadPadSample> = {}): GamepadPadSample {
  return {
    index: 0,
    id: 'Fake Pad (STANDARD GAMEPAD)',
    mapping: 'standard',
    connected: true,
    timestamp: 1,
    axes,
    buttons: Array.from({ length: 17 }, (_, index) => {
      const down = pressed.includes(index);
      return { value: down ? 1 : 0, pressed: down, touched: down };
    }),
    ...overrides,
  };
}

function readAt(mode: ShellPadMode, now: number, ...samples: readonly (GamepadPadSample | null)[]) {
  const reader = createShellPadReader();
  return reader.read(samples, { mode, now });
}

describe('the shell pad reader', () => {
  it('ignores a pad reading nothing, a missing slot or another mapping', () => {
    expect(readAt('shell', 0, null)).toEqual([]);
    expect(readAt('shell', 0, pad([], [0, 0], { connected: false }))).toEqual([]);
    expect(readAt('shell', 0, pad([GUIDE], [0, 0], { mapping: 'weird' }))).toEqual([]);
    expect(readAt('shell', 0, null, pad([GUIDE]))).toEqual(['toggle-shell']);
  });

  it('toggles the shell on the Guide button press only, and only in either mode through its edge', () => {
    const reader = createShellPadReader();
    expect(reader.read([pad([GUIDE])], { mode: 'applet', now: 0 })).toEqual(['toggle-shell']);
    expect(reader.read([pad([GUIDE])], { mode: 'applet', now: 100 })).toEqual([]);
    expect(reader.read([pad([])], { mode: 'applet', now: 200 })).toEqual([]);
    expect(reader.read([pad([GUIDE])], { mode: 'shell', now: 300 })).toEqual(['toggle-shell']);
  });

  it('toggles the shell only once the chord has been held its time', () => {
    const reader = createShellPadReader();
    expect(reader.read([pad([SELECT, START])], { mode: 'applet', now: 1000 })).toEqual([]);
    expect(reader.read([pad([SELECT, START])], { mode: 'applet', now: 1299 })).toEqual([]);
    expect(reader.read([pad([SELECT, START])], { mode: 'applet', now: 1300 })).toEqual(['toggle-shell']);
    expect(reader.read([pad([SELECT, START])], { mode: 'applet', now: 5000 })).toEqual([]);
    // Released and pressed again: the chord arms again.
    expect(reader.read([pad([SELECT])], { mode: 'applet', now: 5016 })).toEqual([]);
    expect(reader.read([pad([SELECT, START])], { mode: 'applet', now: 5020 })).toEqual([]);
    expect(reader.read([pad([SELECT, START])], { mode: 'applet', now: 5320 })).toEqual(['toggle-shell']);
  });

  it('gives an applet every button but the reserved trigger and reports nothing', () => {
    const reader = createShellPadReader();
    expect(reader.read([pad([A, B, START, RB, RIGHT])], { mode: 'applet', now: 0 })).toEqual([]);
    expect(reader.read([pad([A, B, START, RB, RIGHT])], { mode: 'applet', now: 16 })).toEqual([]);
  });

  it('steps focus with the d-pad and repeats a held direction after its delay and interval', () => {
    const reader = createShellPadReader();
    expect(reader.read([pad([RIGHT])], { mode: 'shell', now: 0 })).toEqual(['next']);
    expect(reader.read([pad([RIGHT])], { mode: 'shell', now: 399 })).toEqual([]);
    expect(reader.read([pad([RIGHT])], { mode: 'shell', now: 400 })).toEqual(['next']);
    expect(reader.read([pad([RIGHT])], { mode: 'shell', now: 520 })).toEqual(['next']);
    expect(reader.read([pad([RIGHT])], { mode: 'shell', now: 600 })).toEqual([]);
    // A different direction is a fresh press.
    expect(reader.read([pad([LEFT])], { mode: 'shell', now: 616 })).toEqual(['previous']);
    expect(reader.read([pad([])], { mode: 'shell', now: 632 })).toEqual([]);
    expect(reader.read([pad([DOWN])], { mode: 'shell', now: 648 })).toEqual(['next']);
    expect(reader.read([pad([UP])], { mode: 'shell', now: 664 })).toEqual(['previous']);
  });

  it('steps focus with the left stick and ignores a resting stick', () => {
    const reader = createShellPadReader();
    expect(reader.read([pad([], [0.9, 0])], { mode: 'shell', now: 0 })).toEqual(['next']);
    expect(reader.read([pad([], [-0.9, 0])], { mode: 'shell', now: 16 })).toEqual(['previous']);
    expect(reader.read([pad([], [0, 0.9])], { mode: 'shell', now: 32 })).toEqual(['next']);
    expect(reader.read([pad([], [0, -0.9])], { mode: 'shell', now: 48 })).toEqual(['previous']);
    expect(reader.read([pad([], [0.5, 0.5])], { mode: 'shell', now: 64 })).toEqual([]);
    expect(reader.read([pad([], [0.9, -0.9])], { mode: 'shell', now: 80 })).toEqual(['next']);
    expect(reader.read([pad([], [], { axes: [] })], { mode: 'shell', now: 96 })).toEqual([]);
  });

  it('maps the buttons to the shell acts and never fires Start as the launcher during the chord', () => {
    const reader = createShellPadReader();
    expect(reader.read([pad([A])], { mode: 'shell', now: 0 })).toEqual(['activate']);
    expect(reader.read([pad([])], { mode: 'shell', now: 16 })).toEqual([]);
    expect(reader.read([pad([B])], { mode: 'shell', now: 32 })).toEqual(['dismiss']);
    expect(reader.read([pad([])], { mode: 'shell', now: 48 })).toEqual([]);
    expect(reader.read([pad([START])], { mode: 'shell', now: 64 })).toEqual(['launcher']);
    expect(reader.read([pad([])], { mode: 'shell', now: 80 })).toEqual([]);
    expect(reader.read([pad([RB])], { mode: 'shell', now: 96 })).toEqual(['window-next']);
    expect(reader.read([pad([])], { mode: 'shell', now: 112 })).toEqual([]);
    expect(reader.read([pad([LB])], { mode: 'shell', now: 128 })).toEqual(['window-previous']);
    expect(reader.read([pad([])], { mode: 'shell', now: 144 })).toEqual([]);
    expect(reader.read([pad([SELECT, START])], { mode: 'shell', now: 160 })).toEqual([]);
  });

  it('asks for the toggle alone on a frame that toggles, whatever else is held', () => {
    const reader = createShellPadReader();
    expect(reader.read([pad([GUIDE, RIGHT, A])], { mode: 'shell', now: 0 })).toEqual(['toggle-shell']);
    // A direction held from that frame does not step on the next.
    expect(reader.read([pad([RIGHT])], { mode: 'shell', now: 16 })).toEqual(['next']);
  });
});

describe('masking the shell’s reserved controls', () => {
  function pressedIn(samples: readonly (GamepadPadSample | null)[]): number[] {
    return samples.flatMap((sample) => (sample?.buttons ?? []).flatMap((button, index) => (button.pressed ? [index] : [])));
  }

  it('delivers the Guide button as resting and passes everything else through', () => {
    const masked = maskShellControls([pad([GUIDE, A])]);
    expect(pressedIn(masked)).toEqual([A]);
    const [slot] = masked;
    expect(slot?.buttons[GUIDE]).toMatchObject({ pressed: false, value: 0, touched: false });
  });

  it('delivers Select and Start as resting while both are pressed together', () => {
    expect(pressedIn(maskShellControls([pad([SELECT, START, B])]))).toEqual([B]);
    expect(pressedIn(maskShellControls([pad([SELECT])]))).toEqual([SELECT]);
    expect(pressedIn(maskShellControls([pad([START])]))).toEqual([START]);
  });

  it('leaves a missing slot and another mapping as the browser gave them', () => {
    const other = pad([GUIDE], [0, 0], { mapping: 'weird' });
    const masked = maskShellControls([null, other]);
    expect(masked[0]).toBeNull();
    expect(masked[1]).toBe(other);
    expect(pressedIn(masked)).toEqual([GUIDE]);
  });

  it('hands back the pad unchanged while no reserved control is held', () => {
    const resting = pad([A]);
    expect(maskShellControls([resting])[0]).toBe(resting);
  });

  it('keeps every field of a browser Gamepad, whose fields are prototype getters', () => {
    // A real Gamepad object carries nothing as an own property, so a spread would drop them all.
    const buttons = Array.from({ length: 17 }, (_, index) => new HostButton(index === GUIDE || index === A));
    const host = new HostPad(buttons);
    const [slot] = maskShellControls([host as unknown as GamepadPadSample]);
    expect(slot).toMatchObject({ index: 0, id: 'Host Pad', mapping: 'standard', connected: true, timestamp: 7, axes: [0.5, 0] });
    expect(slot?.buttons[GUIDE]).toMatchObject({ value: 0, pressed: false, touched: false });
    expect(slot?.buttons[A]).toBe(buttons[A]);
  });
});

class HostButton {
  constructor(private readonly down: boolean) {}

  get pressed(): boolean {
    return this.down;
  }

  get touched(): boolean {
    return this.down;
  }

  get value(): number {
    return this.down ? 1 : 0;
  }
}

class HostPad {
  constructor(readonly buttons: readonly HostButton[]) {}

  get index(): number {
    return 0;
  }

  get id(): string {
    return 'Host Pad';
  }

  get mapping(): string {
    return 'standard';
  }

  get connected(): boolean {
    return true;
  }

  get timestamp(): number {
    return 7;
  }

  get axes(): readonly number[] {
    return [0.5, 0];
  }
}
