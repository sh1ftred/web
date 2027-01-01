import { expect } from 'vitest';
import { Given, Then, When } from 'quickpickle';
import type { GamepadPadSample } from '@kehto/services';
import { createShellPadReader, maskShellControls, type ShellPadCommand, type ShellPadMode, type ShellPadReader } from '@kernlize/modules/gamepad';
import { runPadCommand, type PadCommandTargets } from '../../src/shell/pad-commands.ts';
import { activateFocused, stepFocus, type PadFocusScope, type PadFocusTarget } from '../../src/shell/pad-focus.ts';
import { createPadPump } from '../../src/shell/pad-pump.ts';
import { nextListedWindow, padWindowAnchor } from '../../src/shell/windows.ts';

/** The standard-mapping buttons a scenario can name, as the Gamepad API orders them. */
const BUTTONS: Readonly<Record<string, number>> = { A: 0, B: 1, LB: 4, RB: 5, Select: 8, Start: 9, up: 12, down: 13, left: 14, right: 15, Guide: 16 };

const STICK: Readonly<Record<string, readonly [number, number]>> = { right: [0.9, 0], left: [-0.9, 0], up: [0, -0.9], down: [0, 0.9], nowhere: [0, 0] };

/** "Select and Start" is two buttons held together; every other name is one. */
function controlsOf(text: string): string[] {
  return text.split(' and ').map((name) => name.trim());
}

class FakeControl implements PadFocusTarget {
  hidden = false;
  readonly click?: () => void;

  constructor(
    readonly name: string,
    private readonly page: { active: FakeControl | null; clicked: string[] },
    canClick = true,
  ) {
    if (canClick) this.click = () => void page.clicked.push(name);
  }

  get offsetParent(): object | null {
    return this.hidden ? null : {};
  }

  focus(): void {
    this.page.active = this;
  }
}

interface FocusScratch {
  readonly page: { active: FakeControl | null; clicked: string[] };
  readonly controls: FakeControl[];
  readonly scope: PadFocusScope;
}

interface PumpScratch {
  connected: boolean;
  pressed: string[];
  readonly frames: Map<number, () => void>;
  readonly listeners: Set<() => void>;
  stop?: () => void;
}

interface PadScratch {
  reader: ShellPadReader;
  mode: ShellPadMode;
  now: number;
  held: string[];
  stick: readonly [number, number];
  absent: boolean;
  mapping: string;
  connected: boolean;
  last: readonly ShellPadCommand[];
  commands: ShellPadCommand[];
  maskSample?: GamepadPadSample;
  masked: readonly (GamepadPadSample | null)[];
  inShell: boolean;
  acts: string[];
  focus?: FocusScratch;
  activated: boolean;
  listed: { id: string }[];
  focusedWindow: string | null;
  lastApplet?: string;
  pump?: PumpScratch;
}

interface PadWorld {
  shellPad?: PadScratch;
}

function scratch(world: PadWorld): PadScratch {
  const value = world.shellPad;
  if (!value) throw new Error('a shell pad reader comes first');
  return value;
}

function sample(pressed: readonly string[], stick: readonly [number, number], mapping = 'standard', connected = true): GamepadPadSample {
  return {
    index: 0,
    id: 'Fake Pad (STANDARD GAMEPAD)',
    mapping,
    connected,
    timestamp: 1,
    axes: [stick[0], stick[1], 0, 0],
    buttons: Array.from({ length: 17 }, (_, index) => {
      const down = pressed.some((name) => BUTTONS[name] === index);
      return { value: down ? 1 : 0, pressed: down, touched: down };
    }),
  };
}

function frame(pad: PadScratch): void {
  const reading = pad.absent ? [null] : [sample(pad.held, pad.stick, pad.mapping, pad.connected)];
  const last = pad.reader.read(reading, { mode: pad.mode, now: pad.now });
  pad.commands.push(...last);
  pad.last = last;
}

/** A press at its own time, followed by a release, so the next press is an edge again. */
function press(pad: PadScratch, names: string[], stick: readonly [number, number] = [0, 0]): void {
  pad.now += 16;
  pad.held = names;
  pad.stick = stick;
  frame(pad);
  const sent = pad.last;
  pad.now += 16;
  pad.held = [];
  pad.stick = [0, 0];
  frame(pad);
  pad.last = sent;
}

function pressedIn(samples: readonly (GamepadPadSample | null)[]): string[] {
  return samples.flatMap((slot) => (slot?.buttons ?? []).flatMap((button, index) => (button.pressed ? [String(index)] : [])));
}

Given('a shell pad reader', (world: PadWorld) => {
  world.shellPad = {
    reader: createShellPadReader(),
    mode: 'applet',
    now: 0,
    held: [],
    stick: [0, 0],
    absent: false,
    mapping: 'standard',
    connected: true,
    last: [],
    commands: [],
    masked: [],
    inShell: false,
    acts: [],
    activated: false,
    listed: [],
    focusedWindow: null,
  };
});

When('the pad holds {string} in {string} mode', (world: PadWorld, trigger: string, mode: string) => {
  const pad = scratch(world);
  pad.mode = mode as ShellPadMode;
  pad.held = controlsOf(trigger);
  pad.stick = [0, 0];
  pad.now = 0;
  frame(pad);
});

When('the pad is still holding it at {int} milliseconds', (world: PadWorld, now: number) => {
  const pad = scratch(world);
  pad.now = now;
  frame(pad);
});

When('the pad presses {string} in {string} mode', (world: PadWorld, button: string, mode: string) => {
  const pad = scratch(world);
  pad.mode = mode as ShellPadMode;
  press(pad, [button]);
});

When('the pad tilts the left stick {string} in {string} mode', (world: PadWorld, direction: string, mode: string) => {
  const pad = scratch(world);
  pad.mode = mode as ShellPadMode;
  press(pad, [], STICK[direction]!);
});

Given('a pad whose mapping is not standard', (world: PadWorld) => {
  scratch(world).mapping = 'weird';
});

Given('no pad is connected', (world: PadWorld) => {
  scratch(world).connected = false;
});

Then('the pad commands {string}', (world: PadWorld, command: string) => {
  expect(scratch(world).last).toEqual([command]);
});

Then('the pad commanded nothing', (world: PadWorld) => {
  expect(scratch(world).commands).toEqual([]);
});

Then('that frame commands nothing', (world: PadWorld) => {
  expect(scratch(world).last).toEqual([]);
});

Then('the pad commanded {string} once', (world: PadWorld, command: string) => {
  expect(scratch(world).commands.filter((sent) => sent === command)).toHaveLength(1);
});

Given('an applet snapshot with {string} pressed', (world: PadWorld, controls: string) => {
  scratch(world).maskSample = sample(controlsOf(controls), [0, 0]);
});

When('the shell masks its reserved controls', (world: PadWorld) => {
  const pad = scratch(world);
  pad.masked = maskShellControls([pad.maskSample!]);
});

Then('the masked pad has no button pressed', (world: PadWorld) => {
  expect(pressedIn(scratch(world).masked)).toEqual([]);
});

Then('the masked pad has {string} pressed', (world: PadWorld, button: string) => {
  expect(pressedIn(scratch(world).masked)).toEqual([String(BUTTONS[button])]);
});

Then('the masked pad still reads as the pad at slot 0 in the standard mapping', (world: PadWorld) => {
  expect(scratch(world).masked[0]).toMatchObject({ index: 0, id: 'Fake Pad (STANDARD GAMEPAD)', mapping: 'standard', connected: true, timestamp: 1, axes: [0, 0, 0, 0] });
});

function targetsFor(pad: PadScratch): PadCommandTargets {
  return {
    inShell: () => pad.inShell,
    enterShell: () => void pad.acts.push('enter-shell'),
    leaveShell: () => void pad.acts.push('leave-shell'),
    moveFocus: (step) => void pad.acts.push(step === 1 ? 'focus-next' : 'focus-previous'),
    activate: () => void pad.acts.push('activate'),
    dismiss: () => void pad.acts.push('dismiss'),
    launcher: () => void pad.acts.push('launcher'),
    stepWindow: (step) => void pad.acts.push(step === 1 ? 'window-next' : 'window-previous'),
  };
}

Given('the shell is in {string} mode', (world: PadWorld, mode: string) => {
  scratch(world).inShell = mode === 'shell';
});

When('the shell runs the pad command {string}', (world: PadWorld, command: string) => {
  const pad = scratch(world);
  pad.acts = [];
  runPadCommand(command as ShellPadCommand, targetsFor(pad));
});

Then("the shell's acts are {string}", (world: PadWorld, acts: string) => {
  expect(scratch(world).acts.join(', ')).toBe(acts);
});

Given('the shell has the visible controls {string}', (world: PadWorld, names: string) => {
  const page = { active: null as FakeControl | null, clicked: [] as string[] };
  const controls = names
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '')
    .map((name) => new FakeControl(name, page));
  scratch(world).focus = { page, controls, scope: { querySelectorAll: () => controls } };
});

Given("the shell's control {string} is hidden", (world: PadWorld, name: string) => {
  const focus = scratch(world).focus!;
  const control = new FakeControl(name, focus.page);
  control.hidden = true;
  focus.controls.push(control);
});

Given("the shell's focus is outside its controls", (world: PadWorld) => {
  const focus = scratch(world).focus!;
  focus.page.active = new FakeControl('elsewhere', focus.page);
});

Given("the shell's control {string} cannot be clicked", (world: PadWorld, name: string) => {
  const focus = scratch(world).focus!;
  const replacement = new FakeControl(name, focus.page, false);
  const index = focus.controls.findIndex((control) => control.name === name);
  if (index === -1) focus.controls.push(replacement);
  else focus.controls[index] = replacement;
});

When('the shell steps focus forward', (world: PadWorld) => {
  const focus = scratch(world).focus!;
  stepFocus(focus.scope, focus.page.active, 1);
});

When('the shell steps focus backward', (world: PadWorld) => {
  const focus = scratch(world).focus!;
  stepFocus(focus.scope, focus.page.active, -1);
});

Then('focus is on {string}', (world: PadWorld, name: string) => {
  expect(scratch(world).focus!.page.active?.name).toBe(name);
});

Then('nothing holds focus', (world: PadWorld) => {
  expect(scratch(world).focus!.page.active).toBeNull();
});

When('the shell activates the focused control', (world: PadWorld) => {
  const pad = scratch(world);
  pad.activated = activateFocused(pad.focus!.page.active);
});

Then('the control {string} was clicked', (world: PadWorld, name: string) => {
  expect(scratch(world).focus!.page.clicked).toContain(name);
});

Then('the control {string} was not clicked', (world: PadWorld, name: string) => {
  expect(scratch(world).focus!.page.clicked).not.toContain(name);
});

Then('nothing was activated', (world: PadWorld) => {
  expect(scratch(world).activated).toBe(false);
});

Given('the shell lists the windows {string}', (world: PadWorld, ids: string) => {
  const pad = scratch(world);
  pad.listed = ids
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id !== '')
    .map((id) => ({ id }));
  pad.focusedWindow = null;
});

Given('no window holds focus', (world: PadWorld) => {
  scratch(world).focusedWindow = null;
});

Given('the window {string} holds focus', (world: PadWorld, id: string) => {
  scratch(world).focusedWindow = id;
});

Given('the last applet was {string}', (world: PadWorld, id: string) => {
  scratch(world).lastApplet = id;
});

When('the shell steps to the next window', (world: PadWorld) => {
  const pad = scratch(world);
  pad.focusedWindow = nextListedWindow(pad.listed, padWindowAnchor(pad.focusedWindow, pad.lastApplet), 1) ?? null;
});

When('the shell steps to the previous window', (world: PadWorld) => {
  const pad = scratch(world);
  pad.focusedWindow = nextListedWindow(pad.listed, padWindowAnchor(pad.focusedWindow, pad.lastApplet), -1) ?? null;
});

Then('the shell focuses {string}', (world: PadWorld, id: string) => {
  expect(scratch(world).focusedWindow).toBe(id);
});

Then('the shell focuses nothing', (world: PadWorld) => {
  expect(scratch(world).focusedWindow).toBeNull();
});

Given('a shell pad pump with no pad connected', (world: PadWorld) => {
  const pad = scratch(world);
  pad.connected = false;
  pad.held = [];
  pad.stick = [0, 0];
  pad.now = 0;
  const pump: PumpScratch = { connected: false, pressed: [], frames: new Map(), listeners: new Set() };
  pad.pump = pump;
  pump.stop = createPadPump({
    read: () => (pump.connected ? [sample(pump.pressed, [0, 0])] : [null]),
    mode: () => 'shell',
    now: () => pad.now,
    schedule: (frame) => {
      const handle = pump.frames.size + 1;
      pump.frames.set(handle, frame);
      return handle;
    },
    cancel: (handle) => void pump.frames.delete(handle),
    watch: (changed) => {
      pump.listeners.add(changed);
      return () => void pump.listeners.delete(changed);
    },
    run: (command) => void pad.commands.push(command),
  }).start();
});

When('the pad pump runs a frame', (world: PadWorld) => {
  const pump = scratch(world).pump!;
  const [handle, run] = [...pump.frames.entries()][0]!;
  pump.frames.delete(handle);
  run();
});

Then('the pad pump has stopped', (world: PadWorld) => {
  expect(scratch(world).pump!.frames.size).toBe(0);
});

When('a controller is connected', (world: PadWorld) => {
  const pump = scratch(world).pump!;
  pump.connected = true;
  for (const changed of pump.listeners) changed();
});

When('the pad pump is stopped', (world: PadWorld) => {
  scratch(world).pump!.stop?.();
});

When("the pad pump's controller presses {string}", (world: PadWorld, button: string) => {
  scratch(world).pump!.pressed = [button];
});

Then('the pad pump commanded {string}', (world: PadWorld, command: string) => {
  expect(scratch(world).commands).toEqual([command]);
});

Then('the pad pump has a frame scheduled', (world: PadWorld) => {
  expect(scratch(world).pump!.frames.size).toBe(1);
});
