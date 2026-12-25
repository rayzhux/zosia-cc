/**
 * The film. One function of two numbers: how far you have scrolled, and what
 * time it is. Everything else (camera, weather, light, who is where) follows.
 */

import { Track, m4, v3, lerp, clamp, smooth, damp, DEG, TAU, rng } from './math.js';
import * as model from './models.js';
import { girl } from './figure.js';
import { Stars, Crowd, Bubbles, Lanterns } from './lights.js';
import { Rain, Bolt, Gulls, lightning } from './weather.js';
import { Flags } from './flags.js';

/** Scene marks, in screens of scroll. */
export const MARKS = {
  title: 0, girl: 1.9, ship: 3.3, storm: 5.5, under: 7.25, we: 8.55, one: 10.2, work: 11.5, flags: 12.9, fleet: 14.5, still: 18.6, lights: 20.4, home: 21.8, end: 22.8,
};

const LIGHTHOUSE = [0, 0, -6000];
const STILL = [3000, 0, -9000];
const PIER = [-6, 0, -150], GIRL = [-6.65, 1.765, -150.25];
export const TRAITS = ['sharp', 'proactive', 'opinionated', 'bilingual', 'not servile'];

/** Six jobs, six ships: bearing around the lighthouse, distance, heading of the hull. */
const JOBS = [
  { ship: 'research', r: 128, turn: 1.15 },
  { ship: 'boxes', r: 176, turn: -1.0 },
  { ship: 'freighter', r: 168, turn: 1.25 },
  { ship: 'tall', r: 138, turn: -0.95 },
  { ship: 'ferry', r: 160, turn: 1.1 },
  { ship: 'tug', r: 92, turn: -0.8 },
];
const BEARING = (i) => 0.5 + i * 1.02;

/* ---------------------------------------------------------------- weather */

const calm = [0.05, 0.28, 0.72], none = [0, 0, 0];
const SKY = new Track([
  { at: 0, sunAz: 11, sunEl: -3.45, ev: 0, mie: 1.1, sunPow: 1, cloud: [0.50, 0.35, 8200, 800], cloud2: [13000, 0.4, 0.42, 0.33], drift: [0.3, 0.1], fog: [0.0011, 0.05, 0.00002, 0], seaA: calm, seaB: none, chop: 1, foam: 1, gust: 0.7,
    lamps: 1, letters: 1, shafts: 0, sat: 1.25, contrast: 1.26, bloom: 0.07, moonAz: -60, moonEl: 25, moonPow: 0, night: 0, stars: 0.25, milky: 0, rain: 0, drops: 0, wet: 0.35, windy: 0.8, deep: [0.008, 0.032, 0.038], scatter: [0.03, 0.2, 0.18], sway: 0.5, vignette: 0.6, storm: 0, glow: 0, glass: 0, bubbles: 0, murk: [0.012, 0.055, 0.06], rays: 1 },
  { at: 0.7, sunEl: -2.7 },
  { at: 1.45, sunEl: -2.1, letters: 0.85, stars: 0 },
  { at: 2.2, sunEl: -0.2, lamps: 0.75, letters: 0.5, shafts: 0.5, mie: 1.4, fog: [0.0010, 0.05, 0.00002, 0] },
  { at: 3.25, sunEl: 1.7, lamps: 0.45, letters: 0.2, shafts: 1, seaA: [0.07, 0.34, 0.8], mie: 1.4, cloud: [0.46, 0.4, 7000, 800], cloud2: [12000, 0.5, 0.42, 0.33], sat: 1.22 },
  { at: 4.2, sunEl: 4.4, sunAz: 14, lamps: 0.12, letters: 0, seaA: [0.3, 0.6, 0.95], shafts: 0.7, fog: [0.0005, 0.05, 0.00002, 0], sat: 1.15, cloud: [0.44, 0.9, 2600, 900], cloud2: [6000, 1.2, 0.38, 0.35] },
  { at: 5.1, sunPow: 1, sunEl: 8.5, sunAz: 24, lamps: 0.05, seaA: [0.8, 0.95, 1], shafts: 0.2, cloud: [0.52, 1.1, 1400, 1200], cloud2: [5400, 1.3, 0.38, 0.35], wet: 0.2, storm: 0, seaB: none, rain: 0, drops: 0, ev: 0, windy: 1 },
  { at: 5.8, sunEl: 11, sunAz: 40, sunPow: 0.35, cloud: [0.78, 1.3, 1000, 1700], cloud2: [6200, 1.1, 0.35, 0.3], ev: -0.9, lamps: 0.5, seaA: [1, 1, 1], seaB: [0.45, 0.5, 0.6], sat: 1.0, fog: [0.0010, 0.012, 0.00008, 0], rain: 0.05, storm: 0.1, contrast: 1.24 },
  { at: 6.4, sunEl: 14, sunAz: 55, sunPow: 0, cloud: [0.64, 0.55, 900, 1600], cloud2: [4200, 1.3, 0.5, 0.48], ev: -1.45, lamps: 1, seaB: [1.6, 1.4, 1.1], fog: [0.0021, 0.009, 0.00014, 0], rain: 1, drops: 0.75, storm: 1, sat: 1.0, deep: [0.006, 0.030, 0.036], scatter: [0.03, 0.26, 0.26], foam: 1.1, windy: 2, sway: 1.4, wet: 1, bloom: 0.09 },
  { at: 7.05, sunEl: 14, ev: -1.7, seaB: [1.9, 1.5, 1.2], murk: [0.010, 0.052, 0.058], rays: 1, drops: 0.9, rain: 1, storm: 1, bubbles: 0 },
  { at: 7.35, sunPow: 0, bubbles: 1, sway: 0.5, drops: 0, storm: 0.7, sunEl: 6, ev: -2.4 },
  { at: 7.8, murk: [0.004, 0.030, 0.042], rays: 0.8, sunEl: -8, storm: 0, rain: 0, seaB: [0.3, 0.3, 0.4], seaA: [0.6, 0.6, 0.8], lamps: 1, bubbles: 1 },
  { at: 8.35, murk: [0.0012, 0.008, 0.018], rays: 0.2, sunEl: -26, ev: 0, sunPow: 1, cloud: [0.27, 0.8, 1600, 800], cloud2: [5600, 1.6, 0.4, 0.3], seaB: none, seaA: [0.16, 0.34, 0.62], moonPow: 0.10, night: 1, stars: 0.75, milky: 0.05, fog: [0.0009, 0.03, 0.00002, 0], sat: 1.12, bubbles: 0.5, windy: 0.7, foam: 0.6, contrast: 1.12, wet: 0.6 },
  { at: 8.8, bubbles: 0 },
  { at: 9.9, sunEl: -26, seaA: [0.10, 0.26, 0.56], bloom: 0.11, sway: 0.5, stars: 0.6 },
  { at: 10.6, ev: 0 },
  { at: 11.1, sunEl: -24, sunAz: 70, seaA: [0.16, 0.34, 0.66], bloom: 0.085, fog: [0.0012, 0.03, 0.00002, 0], stars: 1, milky: 0.12, moonPow: 0.26, moonAz: 150, moonEl: 30, ev: 0.25 },
  { at: 11.6, ev: 0.35, moonPow: 0.3 },
  { at: 12.2, sunEl: -7, sunAz: 76, moonPow: 0.14, ev: 0, bloom: 0.08, cloud: [0.36, 0.9, 1500, 1000], stars: 0.6, milky: 0.03, night: 0.8 },
  { at: 12.75, sunEl: 3.5, sunAz: 80, moonPow: 0, night: 0, stars: 0, milky: 0, cloud: [0.44, 1, 1300, 1300], cloud2: [4600, 1.1, 0.42, 0.42], seaA: [0.75, 0.9, 1], foam: 1 },
  { at: 13.3, sunEl: 24, sunAz: 62, mie: 0.7, seaA: [1.15, 1.15, 1.1], fog: [0.00012, 0.02, 0.00001, 0], sat: 1.2, bloom: 0.05, lamps: 0.1, foam: 1.25, windy: 1.6, gust: 0.8, deep: [0.008, 0.036, 0.048], scatter: [0.02, 0.17, 0.19] },
  { at: 14.1, sunEl: 27, sunAz: 58, mie: 0.7, foam: 1.25 },
  { at: 14.5, sunEl: 5, sunAz: -66, mie: 1.0, lamps: 0.5, seaA: [0.7, 0.85, 1], bloom: 0.07, cloud: [0.42, 1, 1400, 1100], night: 0 },
  { at: 14.8, sunEl: -4, sunAz: -72, lamps: 1, night: 0.5, stars: 0, seaA: [0.45, 0.7, 0.95] },
  { at: 15.1, sunEl: -13, sunAz: -76, night: 0.9, moonPow: 0.13, moonAz: 150, moonEl: 34, stars: 0.6, milky: 0.05, fog: [0.0012, 0.025, 0.00003, 0], bloom: 0.09, seaA: [0.34, 0.62, 0.9], foam: 0.9 },
  { at: 16.3, sunEl: -26, night: 1, stars: 0.75 },
  { at: 18.49, glass: 0, cloud: [0.25, 0.8, 1600, 800], seaA: [0.34, 0.62, 0.9], stars: 0.8, milky: 0.06, moonPow: 0.12, gust: 0.8, fog: [0.0014, 0.025, 0.00003, 0], sway: 0.5, night: 1 },
  { at: 18.5, glass: 1, ev: 0, cloud: [0, 0, 1600, 800], seaA: [0.004, 0.018, 0.07], stars: 1.5, milky: 1.15, moonPow: 0, gust: 0, fog: [0.0002, 0.05, 0.000005, 0], sway: 0.15, night: 0.75, bloom: 0.08 },
  { at: 20.2, glass: 1, seaA: [0.004, 0.018, 0.07], stars: 1.5, milky: 1.15, gust: 0, sway: 0.2 },
  { at: 21.0, glass: 0, seaA: [0.03, 0.12, 0.34], stars: 1.3, milky: 0.85, gust: 0.7, lamps: 1 },
  { at: 21.69, sunEl: -26, sunAz: 11, night: 0.75, cloud: [0, 0, 1600, 800], stars: 1.3, milky: 0.85, seaA: [0.03, 0.12, 0.34], fog: [0.0002, 0.05, 0.000005, 0], mie: 1.3, sat: 1.12, bloom: 0.08, shafts: 0 },
  { at: 21.71, sunEl: -2.4, sunAz: 9, night: 0, cloud: [0.44, 1, 1500, 900], cloud2: [5000, 1.8, 0.35, 0.35], stars: 0, milky: 0, seaA: calm, fog: [0.0011, 0.05, 0.00002, 0], mie: 1.5, sat: 1.22, bloom: 0.07, shafts: 0.5, wet: 0.35, windy: 0.8, deep: [0.008, 0.032, 0.038], scatter: [0.03, 0.2, 0.18] },
  { at: 22.8, sunEl: 1.4, sunAz: 9, shafts: 1, lamps: 0.6, sway: 0.4 },
]);

/* ----------------------------------------------------------------- camera */

const at = (o, x, y, z) => [o[0] + x, o[1] + y, o[2] + z];
const HARBOUR = new Track([
  { at: 0, eye: [2, 2.0, 64], target: [2.4, 9.3, -45], fov: 38 },
  { at: 0.3, eye: [1.8, 2.1, 60], target: [2.2, 9.3, -45], fov: 38 },
  { at: 1.0, eye: [-2.2, 5.4, 6], target: [-3.6, 8.2, -60], fov: 40 },
  { at: 1.42, eye: [-4.1, 8.1, -40], target: [-4.6, 6.0, -110], fov: 44 },
  { at: 1.75, eye: [-4.6, 6.2, -96], target: [-5.6, 5.6, -150], fov: 42 },
  { at: 2.2, eye: [-5.62, 2.55, -146.2], target: [-4.1, 4.15, -160], fov: 38 },
  { at: 3.0, eye: [-5.60, 2.50, -146.7], target: [-4.2, 4.1, -160], fov: 37 },
  { at: 3.2, eye: [-5.55, 2.50, -147.0], target: [-4.2, 4.0, -160], fov: 37 },
]);
/** Alongside: relative to the ship, whose bow points to -z. */
const ALONGSIDE = new Track([
  { at: 3.2, eye: [-27.55, 2.50, 229.6], target: [-26.2, 4.0, 216.6], fov: 37, stick: 0 },
  { at: 3.62, eye: [-13, 3.2, 172], target: [-4, 5.5, 62], fov: 40, stick: 1 },
  { at: 4.12, eye: [3.2, 5.4, 84], target: [0.4, 6.3, 62], fov: 42 },
  { at: 4.35, eye: [15.5, 5.0, 66], target: [9, 6.6, 20], fov: 46 },
  { at: 4.85, eye: [18.5, 4.0, -14], target: [9, 6.8, -66], fov: 50 },
  { at: 5.2, eye: [21, 2.5, -78], target: [3, 8.2, -56], fov: 50 },
  { at: 5.5, eye: [24, 2.4, -84], target: [0, 8.6, -42], fov: 46, stick: 1 },
  { at: 5.95, eye: [30, 3.4, 70], target: [2, 9, -10], fov: 42 },
  { at: 6.5, eye: [22, 4.4, 128], target: [0, 9.5, 0], fov: 38 },
  { at: 7.05, eye: [14, 3.2, 122], target: [0, 9, 0], fov: 38 },
  { at: 7.3, eye: [12, 1, 120], target: [0, 9, 0], fov: 42, stick: 1 },
]);
const NIGHT = new Track([
  { at: 7.3, eye: [0, -1.6, 410], target: [0, -3, 380], fov: 46, roll: -6 },
  { at: 7.62, eye: [0, -10, 416], target: [0, -26, 388], fov: 50, roll: 5 },
  { at: 7.95, eye: [0, -11.5, 420], target: [0, -10, 390], fov: 52, roll: 3 },
  { at: 8.2, eye: [0, -9, 421], target: [0, 12, 392], fov: 52, roll: -2 },
  { at: 8.45, eye: [0, -3.6, 421], target: [0, 5, 392], fov: 46, roll: 0 },
  { at: 8.62, eye: [0, 1.6, 420], target: [0, 4.4, 390], fov: 42, roll: 0 },
  { at: 8.9, eye: [-4, 3, 422], target: [-1, 6.2, 390], fov: 40, roll: 0 },
  { at: 9.4, eye: [-16, 5, 428], target: [-14, 9.4, 390], fov: 38 },
  { at: 9.8, eye: [0, 5.4, 424], target: [0, 50, 0], fov: 38 },
  { at: 10.15, eye: [14, 6, 408], target: [0, 50, 0], fov: 38 },
  { at: 10.75, eye: [10, 5.5, 190], target: [0, 24, 0], fov: 38 },
  { at: 11.15, eye: [-8, 5, 104], target: [-1, 17.5, 0], fov: 38 },
  { at: 11.8, eye: [-52, 6.5, 76], target: [18, 17.5, 12.5], fov: 38 },
  { at: 12.5, eye: [-84, 9, 18], target: [4.5, 17, 21], fov: 38 },
  { at: 13.1, eye: [-66, 4.4, -44], target: [-5.5, 18, 8.3], fov: 42 },
  { at: 14.1, eye: [-55, 3.8, -56], target: [-7, 18, 7], fov: 42 },
  { at: 14.7, eye: [-46, 24, -56], target: [8, 18, 14], fov: 42 },
]);
const MIRROR = new Track([
  { at: 18.5, eye: [38, 1.5, 9.9], target: [0, 8.5, 0], fov: 54, roll: 0 },
  { at: 18.85, eye: [37.5, 1.2, 9.9], target: [0, 1.2, 0], fov: 54, roll: 0 },
  { at: 18.95, eye: [37.5, 1.2, 9.9], target: [0, 1.2, 0], fov: 54, roll: 0 },
  { at: 19.8, eye: [35, 1.0, 10.3], target: [0, 1.0, 0], fov: 54, roll: 180 },
  { at: 20.15, eye: [34.5, 1.0, 10.3], target: [0, 1.0, 0], fov: 54, roll: 180 },
]);
const RISE = new Track([
  { at: 20.15, eye: [34.5, 1.0, 10.3], target: [0, 1.0, 0], fov: 54 },
  { at: 20.6, eye: [36, 9, 10], target: [-55, 11, -13], fov: 52 },
  { at: 21.2, eye: [42, 42, 12], target: [-190, 30, -46], fov: 50 },
  { at: 21.7, eye: [45, 48, 13], target: [-190, 35, -46], fov: 50 },
]);
const HOME = new Track([
  { at: 21.7, eye: [7, 2.7, -126], target: [-4, 4.4, -170], fov: 38 },
  { at: 22.8, eye: [3.2, 2.45, -133.5], target: [-5.6, 4.3, -170], fov: 38 },
]);

/**
 * Phones get their own framing: shift the picture (s) and widen the lens (z) to
 * leave room for the words, and start far enough out to read the whole name.
 */
const TALL = new Track([
  { at: 0, s: [0, 0.02], z: 1 }, { at: 1.2, s: [0, 0.02] }, { at: 1.75, s: [-0.5, 0], z: 1 }, { at: 3.15, s: [-0.5, 0], z: 1 }, { at: 3.8, s: [0, 0], z: 1 },
  { at: 4.35, s: [-0.1, 0], z: 1.1 }, { at: 4.85, s: [-0.62, 0.04], z: 1.16 }, { at: 5.5, s: [-0.3, 0.02], z: 1.1 }, { at: 6.0, s: [0, 0.02], z: 1 }, { at: 7.3, s: [0, 0], z: 1 },
  { at: 9.4, s: [0, 0.02], z: 1 }, { at: 10.8, s: [0, 0.02], z: 1 }, { at: 11.4, s: [0, -0.06], z: 1.05 },
  { at: 11.8, s: [-0.5, -0.36], z: 1.05 }, { at: 12.5, s: [-0.5, -0.42], z: 1.05 }, { at: 13.1, s: [-0.24, -0.4], z: 1.12 }, { at: 14.2, s: [-0.24, -0.4], z: 1.12 },
  { at: 14.9, s: [0.36, -0.5], z: 1.1 }, { at: 18.2, s: [0.36, -0.5], z: 1.1 }, { at: 18.45, s: [0, 0], z: 1 }, { at: 21.7, s: [0, 0], z: 1 }, { at: 21.72, s: [0.12, 0.04], z: 1 }, { at: 22.8, s: [0.12, 0.04], z: 1 },
]);
const HARBOUR_TALL = new Track([
  { at: 0, eye: [8, 2.4, 148], target: [8, 12, -45], fov: 38 },
  { at: 0.3, eye: [7.6, 2.6, 140], target: [7.6, 12, -45], fov: 38 },
  { at: 1.0, eye: [-2.2, 6.0, 24], target: [-3.4, 9, -60], fov: 39 },
  { at: 1.42, eye: [-4.1, 8.1, -40], target: [-4.6, 6.0, -110], fov: 42 },
  { at: 1.75, eye: [-4.6, 6.2, -96], target: [-5.6, 5.6, -150], fov: 40 },
  { at: 2.2, eye: [-5.62, 2.55, -145.2], target: [-4.6, 4.05, -160], fov: 36 },
  { at: 3.0, eye: [-5.60, 2.50, -145.9], target: [-4.6, 4.0, -160], fov: 36 },
  { at: 3.2, eye: [-5.55, 2.50, -147.0], target: [-4.2, 4.0, -160], fov: 37 },
]);

const SHIP_Z = new Track([
  { at: 0, z: -205 }, { at: 1.5, z: -262 }, { at: 2.2, z: -330 }, { at: 3.2, z: -376.6 }, { at: 3.7, z: -470 }, { at: 4.4, z: -780 }, { at: 5.5, z: -1700 }, { at: 7.3, z: -2300 },
]);

export class Film {
  constructor(stage, { fleet = 79 } = {}) {
    this.stage = stage;
    const { gl, q } = stage;
    this.stars = new Stars(gl);
    stage.galaxy = this.stars.galaxy;
    this.crowd = new Crowd(gl, q.crowd);
    this.bubbles = new Bubbles(gl);
    this.rain = new Rain(gl, stage.tier === 'low' ? 4000 : 9000);
    this.bolt = new Bolt(gl);
    this.gulls = new Gulls(gl);
    // Five lines from the lantern to the sea, fanned across the frame of the shot that shows them.
    const shot = NIGHT.at(13.6), f = v3.norm([-shot.eye[0], 0, -shot.eye[2]]) /* toward the tower */, across = [-f[2], 0, f[0]];
    const top = at(LIGHTHOUSE, 0, 35.3, 0), spot = [-29, -14.5, 13, 29.5, 47], near = [8, 14, 15, 12, 6];
    this.lines = TRAITS.map((word, i) => {
      const to = v3.add(LIGHTHOUSE, [across[0] * spot[i] - f[0] * near[i], 1.2, across[2] * spot[i] - f[2] * near[i]]);
      const len = v3.len(v3.sub(to, top)), run = word.replace(/ /g, '').length * 2.75 + (word.includes(' ') ? 1.5 : 0);
      return { word, from: top, to, start: clamp((len - run) * 0.72 / len, 0.1, 0.66) };
    });
    this.wind = v3.add(v3.mul(across, 0.95), v3.mul(f, 0.31));
    this.flags = new Flags(gl, this.lines);
    this.travel = 0;
    this.fleetCount = fleet;
    this.fleet = this.#scatterFleet();
    this.lanterns = new Lanterns(gl, this.fleet.map((f) => ({ pos: [f.pos[0], f.lamp, f.pos[2]], colour: f.colour, size: 5, on: f.on, period: f.period, dark: f.dark, phase: f.phase })));
    stage.passes = [this.stars, this.gulls, this.flags, this.crowd, this.lanterns, this.rain, this.bolt, this.bubbles];
  }

  /** Builds the world a piece at a time so the page never locks up. */
  async build(breathe = async () => {}) {
    const { gl } = this.stage, M = (this.mesh = {});
    const make = async (name, fn) => { M[name] = fn(gl); await breathe(name); };
    await this.stage.names(['PLURIBUS', 'GDAŃSK', 'UNUM'], '700 $ Signika, sans-serif');
    await make('title', (g) => model.word(g, 'Zosia', 26, 5));
    await make('town', model.oldTown);
    await make('yard', model.shipyard);
    await make('pier', model.pier);
    await make('girl', girl);
    await make('freighter', model.freighter);
    await make('breakwaters', model.breakwaters);
  }
  /** The rest, needed only once someone has started to scroll. */
  async buildRest(breathe = async () => {}) {
    const { gl } = this.stage, M = this.mesh;
    const make = async (name, fn) => { M[name] = fn(gl); await breathe(name); };
    await make('lighthouse', model.lighthouse);
    await make('research', model.researchShip);
    await make('boxes', model.containerShip);
    await make('tall', model.tallShip);
    await make('ferry', model.ferry);
    await make('tug', model.tug);
    await make('trawler', model.trawler);
    await make('dinghy', model.dinghy);
    await make('unum', (g) => model.freighter(g, { nameRow: 2, colour: 0x173f3a }));
    this.complete = true;
  }

  /** One light per page, thinning toward the horizon. */
  #scatterFleet() {
    const R = rng(79), kinds = ['trawler', 'tug', 'trawler', 'research', 'freighter', 'trawler', 'boxes', 'ferry', 'trawler', 'tall'];
    const lamp = { trawler: 13, tug: 15, research: 21, freighter: 27, boxes: 34, ferry: 27, tall: 36 };
    const warm = [[1, 0.62, 0.26], [1, 0.72, 0.38], [1, 0.54, 0.20], [1, 0.84, 0.60], [0.70, 0.86, 1]];
    return Array.from({ length: this.fleetCount }, (_, i) => {
      const t = (i + 0.5) / this.fleetCount, r = 270 + 4300 * Math.pow(t, 1.5), a = -1.335 + (R() - 0.5) * 2.1 * (1 - 0.35 * t);
      const kind = kinds[Math.floor(R() * kinds.length)];
      return {
        kind, r, lamp: lamp[kind], pos: at(STILL, Math.sin(a) * r, 0, -Math.cos(a) * r), yaw: R() * TAU, on: 20.35 + 0.95 * Math.pow(t, 0.6) + R() * 0.12,
        colour: R.pick(warm), period: 5 + R() * 7, dark: R() < 0.4 ? 0.12 : 0, phase: R(),
      };
    });
  }

  /** Everything the stage needs to draw this instant. */
  frame(p, t, dt = 0, { look = [0, 0], time = 0 } = {}) {
    const v = SKY.at(clamp(p, 0, MARKS.end)), M = this.mesh, solids = [];
    v.sea = { a: v.seaA, b: v.seaB, chop: v.chop, foam: v.foam, gust: v.gust, glass: v.glass };
    // Wait at the start and the dawn comes to you.
    v.sunEl += 0.62 * (1 - Math.exp(-time / 22)) * (1 - smooth(0, 1.2, p));
    v.flash = 0;
    v.crowd = null;
    v.beam = null;
    v.flags = 0;
    v.gulls = null;
    v.lanterns = null;
    v.shadow = null;
    v.under = false;
    const add = (name, matrix, o = {}) => { if (M[name]) solids.push({ mesh: M[name], matrix, ...o }); };
    const wakes = { a: new Float32Array(8), b: new Float32Array(8) };
    const lamps = new Float32Array(16);
    const tall = this.stage.aspect < 0.85;
    let cam, water = 0;

    // While the camera keeps station on the ship, both sail on, so the sea keeps moving when the visitor stops.
    const cruising = smooth(3.7, 4.3, p) * (1 - smooth(7.0, 7.3, p));
    if (p > 3.6 && p < 7.3) this.travel += dt * 6.5 * cruising; else this.travel *= 1 - damp(3, dt);
    const shipZ = SHIP_Z.at(p).z - this.travel, ocean = this.stage.ocean;

    const float = (x, z, yaw, L, B, still = 1) => {
      // Ride the same waves the water shader is drawing.
      const s = Math.sin(yaw), c = Math.cos(yaw), h = (dx, dz) => ocean.heightAt(x + dx, z + dz);
      const f = h(-s * L * 0.33, -c * L * 0.33), b = h(s * L * 0.33, c * L * 0.33), r = h(c * B * 0.45, -s * B * 0.45), l = h(-c * B * 0.45, s * B * 0.45);
      return m4.trs([x, ((f + b) * 0.35 + (r + l) * 0.15) * still, z], yaw, Math.atan2(f - b, L * 0.66) * still, Math.atan2(r - l, B * 0.9) * 0.55 * still);
    };

    if (p < 7.3 || p > 21.7) {
      /* ------------------------------------------------ the harbour */
      const home = p > 21.7;
      if (p < 6.2 || home) {
        add('town'); add('yard'); add('breakwaters');
        add('pier', m4.trs(PIER)); add('girl', m4.trs(GIRL, home ? -0.18 : -0.12), {});
        if (M.pier) lamps.set([PIER[0] + M.pier.lamp[0], M.pier.lamp[1], PIER[2] + M.pier.lamp[2], 5.5 * v.lamps], 0);
      }
      if (!home && p < 3.4) add('title', m4.trs([8, 0, -45]));
      if (!home) {
        const x = 22, L = 124, B = 18;
        add('freighter', float(x, shipZ, 0, L, B, p > 5 ? 1 : 0.6));
        const way = smooth(0.2, 2, p) * 0.6 + 0.4 * smooth(3, 4, p) + 0.1 * smooth(4, 5, p) - 0.6 * smooth(5.7, 6.4, p);
        wakes.a.set([x, shipZ, 0, L]); wakes.b.set([B, way, 0, 0]);
        if (p < 3.2) cam = (tall ? HARBOUR_TALL : HARBOUR).at(p);
        else {
          cam = ALONGSIDE.at(p);
          const o = [x, 0, lerp(SHIP_Z.at(3.2).z, shipZ, clamp(cam.stick * 1))];
          cam.eye = v3.add(cam.eye, o); cam.target = v3.add(cam.target, o);
        }
        v.shadow = p < 1.9 ? { at: [0, 6, -70], radius: 130 } : p < 3.5 ? { at: [GIRL[0], 1.6, GIRL[2]], radius: 7 } : { at: [x, 8, shipZ], radius: 84 };
        v.gulls = p < 5.9 ? (p < 3.3 ? { at: [6, 17, -190], range: [90, 16, 110], share: 0.5 } : { at: [x + 6, 21, shipZ + 4], range: [46, 16, 120], share: 1 }) : null;
      } else {
        const z = lerp(-520, -330, smooth(21.7, 22.8, p)), yaw = Math.PI + 0.10;
        add('unum', float(30, z, yaw, 124, 18, 0.6));
        wakes.a.set([30, z, -yaw, 124]); wakes.b.set([18, 0.7, 0, 0]);
        cam = HOME.at(p);
        v.shadow = { at: [GIRL[0], 1.6, GIRL[2]], radius: 7 };
        v.gulls = { at: [6, 18, -240], range: [90, 16, 90], share: 0.6 };
      }
      if (!home && p > 5.6) {
        // Storm: the camera is a swimmer, not a drone.
        water = ocean.heightAt(cam.eye[0], cam.eye[2]) * smooth(5.6, 6.2, p);
        const L = lightning(t, { at: [cam.eye[0] + 260, 0, cam.eye[2] - 2300], spread: 900 });
        L.power *= smooth(6.1, 6.4, p) * v.storm;
        v.bolt = L; v.flash = L.power * 1.0;
        v.flashDir = v3.norm([L.pos[0] - cam.eye[0], 260, L.pos[2] - cam.eye[2]]);
        const gulp = smooth(7.02, 7.3, p);
        cam.eye[1] = lerp(cam.eye[1] + water, water - 1.6, gulp); cam.target[1] += water * 0.6;
        v.under = p > 6.98;
      }
    } else if (p < 18.5) {
      /* ---------------------------------------------- the lighthouse */
      const O = LIGHTHOUSE, lit = smooth(10.95, 11.12, p);
      if (p < 14.7) {
        cam = NIGHT.at(p);
        cam.eye = v3.add(cam.eye, O); cam.target = v3.add(cam.target, O);
      }
      if (p < 8.9) {
        water = ocean.heightAt(cam.eye[0], cam.eye[2]);
        cam.eye[1] += water; cam.target[1] += water;
        v.under = p < 8.72;
      }
      if (p < 11.6) {
        v.crowd = {
          at: O, rise: smooth(7.35, 8.9, p), gather: invert(8.75, 9.75, p), become: invert(10.2, 10.98, p),
          fade: 1 - smooth(11.0, 11.35, p), shape: tall ? [68, 24, 27.6, 1.6] : [128, 26, 27.6, 1.6], spread: 440,
          gain: lerp(tall ? lerp(1, 0.55, smooth(9, 9.7, p)) : 1, tall ? 0.2 : 0.27, smooth(10.2, 10.9, p)),
        };
      }
      add('lighthouse', m4.trs(O), { fade: smooth(10.88, 11.12, p) });
      if (p > 10.88) lamps.set([O[0], 31, O[2], 160 * lit * v.lamps], 4);

      // Before the ships, the beam turns by the clock; with them, by the hand that scrolls.
      const idle = t * 0.42;
      let az = idle, power = 9 * lit * v.lamps;
      if (p > 14.1) {
        const s = clamp((p - 14.9) / 0.6, 0, 5), i = Math.floor(s), f = smooth(0.52, 1, s - i);
        const bearing = lerp(BEARING(i), BEARING(Math.min(5, i + 1)), f) + Math.sin(t * 0.23) * 0.012;
        const lag = lerp(BEARING(i), BEARING(Math.min(5, i + 1)), smooth(0.40, 1, s - i));
        const enter = smooth(14.25, 14.85, p);
        az = lerp(nearest(idle, bearing), bearing, enter);
        const out = smooth(18.1, 18.45, p);
        this.job = p > 14.72 && p < 18.3 ? i + (f > 0.5 ? 1 : 0) : -1;
        this.jobLit = p > 14.72 && p < 18.3 ? 1 - Math.sin(Math.PI * clamp(f)) : 0;
        // Beside the lamp and a little behind it: the tower at the right, the beam crossing to the ship.
        const c = Math.cos(lag), q = Math.sin(lag);
        const E = [O[0] - c * 60 + q * 30, 36, O[2] - q * 60 - c * 30], T = [O[0] + c * 95 + q * 44, 10, O[2] + q * 95 - c * 44];
        const b = NIGHT.at(Math.min(p, 14.7)), k = smooth(14.3, 14.85, p);
        cam = { eye: v3.lerp(v3.add(b.eye, O), E, k), target: v3.lerp(v3.add(b.target, O), T, k), fov: lerp(b.fov, 42, k), roll: 0 };
        // At the end the beam comes round and looks straight at you.
        if (out > 0) { const back = Math.atan2(cam.eye[2] - O[2], cam.eye[0] - O[0]); az = lerp(az, nearest(back, az), out); power *= 1 + 3 * out; v.white = smooth(18.32, 18.5, p); }
        JOBS.forEach((j, n) => {
          const a = BEARING(n), mesh = M[j.ship];
          if (!mesh || Math.abs(n - s) > 1.6) return;
          const yaw = -a - Math.PI / 2 + j.turn, way = Math.sin(t * 0.03 + n) * 18;
          const x = O[0] + Math.cos(a) * j.r - Math.sin(yaw) * way, z = O[2] + Math.sin(a) * j.r - Math.cos(yaw) * way;
          add(j.ship, float(x, z, yaw, mesh.L, mesh.B));
          if (wakes.b[1] === 0) { wakes.a.set([x, z, -yaw, mesh.L]); wakes.b.set([mesh.B, 0.55, 0, 0]); }
          else if (wakes.b[5] === 0) { wakes.a.set([x, z, -yaw, mesh.L], 4); wakes.b.set([mesh.B, 0.55, 0, 0], 4); }
        });
      }
      const day = smooth(12.6, 12.95, p) * (1 - smooth(14.35, 14.8, p));
      if (p > 10.9) v.beam = { pos: at(O, 0, 29.7, 0), az, el: -0.052, power, width: 0.055, air: 0.030 * lit * (1 - 0.85 * day), thin: 0.0009 };
      v.wind = this.wind;
      v.flags = day > 0 ? smooth(12.8, 13.2, p) * (1 - smooth(14.3, 14.6, p)) * 1.01 : 0;
      if (p > 12.3 && p < 14.9) { v.gulls = { at: at(O, 6, 27, 8), range: [70, 26, 60], share: 0.8 }; v.shadow = { at: at(O, 0, 14, 0), radius: 48 }; }
    } else {
      /* ------------------------------------ the still night, and the lights */
      const O = STILL, flip = p < 20.15;
      cam = flip ? MIRROR.at(p) : RISE.at(p);
      cam.eye = v3.add(cam.eye, O); cam.target = v3.add(cam.target, O);
      add('dinghy', m4.trs([O[0], 0.02 + 0.015 * Math.sin(t * 0.8), O[2]], -0.45, 0.004 * Math.sin(t * 0.7), 0.012 * Math.sin(t * 0.55)));
      v.glow = 1.5;
      if (this.fleet && p > 20.2) {
        v.lanterns = { now: p, gain: 2 };
        for (const f of this.fleet) {
          if (f.r > 1300) continue; // beyond that a ship is only its light
          const on = smooth(f.on, f.on + 0.12, p);
          if (on <= 0) continue;
          const m = M[f.kind];
          add(f.kind, m4.trs([f.pos[0], lerp(-0.4, 0, on), f.pos[2]], f.yaw), { shadow: false, fade: on, boat: f });
        }
      }
      v.white = 1 - smooth(18.5, 18.66, p);
    }

    // The visitor's hand moves the camera a little; near things shift more than far ones.
    const d = v3.sub(cam.target, cam.eye), reach = Math.min(1, v3.len(d) * 0.012) * (v.under ? 0.4 : 1);
    const right = v3.norm([-d[2], 0, d[0]]), turned = Math.cos((cam.roll || 0) * DEG);
    cam.eye = v3.add(cam.eye, v3.add(v3.mul(right, look[0] * reach * turned), [0, -look[1] * reach * 0.35 * turned, 0]));
    if (cam.eye[1] < 0.5 && !v.under) cam.eye[1] = 0.5;
    if (tall) { const f = TALL.at(p); v.shift = f.s; v.zoom = f.z; }

    // A held camera breathes.
    const s = v.sway, n = (f, o) => Math.sin(t * f + o) + 0.6 * Math.sin(t * f * 1.73 + o * 2.1);
    cam.eye = v3.add(cam.eye, [n(0.31, 1) * 0.035 * s, n(0.37, 4) * 0.03 * s, 0]);
    cam.target = v3.add(cam.target, [n(0.23, 2) * 0.05 * s, n(0.29, 5) * 0.04 * s, 0]);
    Object.assign(v, cam);
    v.roll = (cam.roll || 0) + n(0.27, 3) * 0.10 * s + (p > 5.7 && p < 7.3 ? n(0.6, 7) * 1.6 * v.storm : 0);
    v.near = p > 1.9 && p < 3.4 || p > 21.7 ? 0.08 : 0.25;
    this.stage.solids = solids;
    this.stage.wakes = wakes;
    this.stage.lamps = lamps;
    v.glow = (v.glow || 0) || 1;
    return v;
  }
}

const invert = (a, b, x) => clamp((x - a) / (b - a));
/** The copy of angle `a` closest to `b`. */
const nearest = (a, b) => a + Math.round((b - a) / TAU) * TAU;
