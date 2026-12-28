import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input, stick } from '../../src/ship/input';
import { distanceText, lightTimeText, speedText } from '../../src/text';

type Handler = (e: unknown) => void;
const page = new Map<string, Handler>(), canvas = new Map<string, Handler>();
let pads: unknown[] = [];
const make = (grab = false) => {
  const said: string[] = [];
  const input = new Input({ addEventListener: (t: string, h: Handler) => canvas.set(t, h), setPointerCapture: () => undefined } as unknown as HTMLElement, (c) => said.push(c), () => grab, () => true);
  return { input, said };
};
const key = (code: string, type = 'keydown', repeat = false) => page.get(type)!({ code, repeat, preventDefault: () => undefined });
beforeEach(() => {
  page.clear(); canvas.clear(); pads = [];
  vi.stubGlobal('addEventListener', (t: string, h: Handler) => page.set(t, h)); vi.stubGlobal('innerHeight', 1000); vi.stubGlobal('navigator', { getGamepads: () => pads });
});
afterEach(() => vi.unstubAllGlobals());

describe('controls', () => {
  it('turns held keys into thrust and turning, and stops when the window loses focus', () => {
    const { input } = make(); key('KeyW'); key('KeyA'); key('ArrowUp'); key('KeyE');
    expect(input.read(0.016)).toMatchObject({ push: [-1, 0, 1], turn: [1, 0, -1] });
    page.get('blur')!({}); expect(input.read(0.016)).toMatchObject({ push: [0, 0, 0], turn: [0, 0, 0] });
  });
  it('sends a command once per press', () => { const { said } = make(); key('KeyG'); key('KeyG', 'keydown', true); expect(said).toEqual(['auto']); });
  it('steers towards the drag: right and down', () => {
    const { input } = make(); canvas.get('pointerdown')!({ button: 0, clientX: 100, clientY: 100, pointerId: 1 }); canvas.get('pointermove')!({ clientX: 180, clientY: 180, movementX: 80, movementY: 80 });
    const { turn } = input.read(0.016); expect(turn[0]).toBeLessThan(0); expect(turn[1]).toBeLessThan(0); expect(turn[2]).toBe(0);
    canvas.get('pointerup')!({}); expect(input.read(0.016).turn).toEqual([0, 0, 0]);
  });
  it('does not steer when a switch took the click', () => { const { input } = make(true); canvas.get('pointerdown')!({ button: 0, clientX: 1, clientY: 1, pointerId: 1 }); expect(input.steer).toBeNull(); });
  it('reads a gamepad, ignoring stick wander', () => {
    const { input, said } = make(), buttons = Array.from({ length: 17 }, () => ({ value: 0, pressed: false })), pad = { mapping: 'standard', axes: [0.05, -1, 1, 0.05], buttons }; pads = [null, pad];
    buttons[7] = { value: 0.5, pressed: true }; buttons[2] = { value: 1, pressed: true };
    const r = input.read(0.016); expect(r.push).toEqual([0, 1, 0.5]); expect(r.turn[1]).toBe(-1); input.read(0.016); expect(said).toEqual(['cruise']);
    expect(stick(0.1)).toBe(0); expect(stick(-1)).toBe(-1);
  });
});

describe('numbers as shown', () => {
  it('gives speed in km/s, then in multiples of c', () => { expect(speedText(7.664)).toBe('7.66 km/s'); expect(speedText(29000)).toBe('29,000 km/s'); expect(speedText(299792.458 * 2.5)).toBe('2.50 c'); });
  it('gives distance and light travel time', () => { expect(distanceText(0.25)).toBe('250 m'); expect(distanceText(149597870.7)).toBe('1.00 AU'); expect(lightTimeText(149597870.7)).toBe('8 min 19 s'); expect(lightTimeText(384400)).toBe('1.3 s'); });
});
