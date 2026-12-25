/**
 * The film. One function of two numbers: how far you have scrolled, and what
 * time it is. Everything else (camera, weather, light, who is where) follows.
 */

import { Track, m4, v3, lerp, clamp, smooth, damp, DEG, TAU, rng } from './math.js';
import * as model from './models.js';
import { girl } from './figure.js';
import { Stars, Crowd, Bubbles } from './lights.js';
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
  { at: 0, sunAz: 11, sunEl: -3.1, ev: 0, mie: 1.5, cloud: [0.47, 1, 1500, 900], cloud2: [5200, 1.7, 0.35, 0.35], drift: [0.3, 0.1], fog: [0.0011, 0.05, 0.00002, 0], seaA: calm, seaB: none, chop: 1, foam: 1, gust: 0.7,
    lamps: 1, letters: 1, shafts: 0, sat: 1.22, contrast: 1.12, bloom: 0.07, moonAz: -60, moonEl: 25, moonPow: 0, night: 0, stars: 0.25, milky: 0, rain: 0, drops: 0, wet: 0.35, windy: 0.8, deep: [0.008, 0.032, 0.038], scatter: [0.03, 0.2, 0.18], sway: 0.5, vignette: 0.6, storm: 0, glow: 0, bubbles: 0 },
  { at: 1.45, sunEl: -1.7, letters: 0.85, stars: 0 },
  { at: 2.2, sunEl: 0.1, lamps: 0.75, letters: 0.5, shafts: 0.5, fog: [0.0010, 0.05, 0.00002, 0] },
  { at: 3.25, sunEl: 1.7, lamps: 0.45, letters: 0.2, shafts: 1, seaA: [0.07, 0.34, 0.8], mie: 1.4, cloud: [0.47, 1, 1500, 900] },
  { at: 4.2, sunEl: 4.4, sunAz: 14, lamps: 0.12, letters: 0, seaA: [0.3, 0.6, 0.95], shafts: 0.7, fog: [0.0005, 0.05, 0.00002, 0], sat: 1.15 },
  { at: 5.1, sunEl: 8.5, sunAz: 24, lamps: 0.05, seaA: [0.8, 0.95, 1], shafts: 0.2, cloud: [0.52, 1.1, 1400, 1200], cloud2: [5400, 1.3, 0.38, 0.35], wet: 0.2, storm: 0, seaB: none, rain: 0, drops: 0, ev: 0, windy: 1 },
  { at: 5.8, sunEl: 7.5, sunAz: 40, cloud: [0.78, 1.3, 1000, 1700], cloud2: [6200, 1.1, 0.35, 0.3], ev: -0.7, lamps: 0.5, seaA: [1, 1, 1], seaB: [0.45, 0.5, 0.6], sat: 1.0, fog: [0.0010, 0.012, 0.00008, 0], rain: 0.05, storm: 0.1, contrast: 1.16 },
  { at: 6.4, sunEl: 5, sunAz: 55, cloud: [0.86, 1.6, 800, 2200], cloud2: [6800, 1, 0.32, 0.42], ev: -1.7, lamps: 1, seaB: [1, 1, 1], fog: [0.0021, 0.009, 0.00014, 0], rain: 1, drops: 0.75, storm: 1, sat: 0.92, deep: [0.007, 0.026, 0.031], scatter: [0.05, 0.19, 0.19], foam: 1.15, windy: 2, sway: 1.4, wet: 1, bloom: 0.09 },
  { at: 7.05, sunEl: 2.5, ev: -2.0, seaB: [1.2, 1.1, 1], drops: 0.9, rain: 1, storm: 1, bubbles: 0 },
  { at: 7.35, bubbles: 1, sway: 0.5, drops: 0, storm: 0.7, sunEl: 0 },
  { at: 7.8, sunEl: -8, storm: 0, rain: 0, seaB: [0.3, 0.3, 0.4], seaA: [0.6, 0.6, 0.8], lamps: 1, bubbles: 1 },
  { at: 8.35, sunEl: -26, ev: 0, cloud: [0.27, 0.8, 1600, 800], cloud2: [5600, 1.6, 0.4, 0.3], seaB: none, seaA: [0.16, 0.34, 0.62], moonPow: 0.10, night: 1, stars: 0.75, milky: 0.05, fog: [0.0009, 0.03, 0.00002, 0], sat: 1.12, bubbles: 0.5, windy: 0.7, foam: 0.6, contrast: 1.12, wet: 0.6 },
  { at: 8.8, bubbles: 0 },
  { at: 9.9, sunEl: -26, seaA: [0.10, 0.26, 0.56], bloom: 0.11, sway: 0.5, stars: 0.6 },
  { at: 11.1, sunEl: -24, sunAz: 70, seaA: [0.16, 0.34, 0.66], bloom: 0.10, fog: [0.0012, 0.03, 0.00002, 0], stars: 0.9, milky: 0.09, moonPow: 0.12, moonAz: -60 },
  { at: 12.2, sunEl: -7, sunAz: 76, bloom: 0.08, cloud: [0.36, 0.9, 1500, 1000], stars: 0.6, milky: 0.03, night: 0.8 },
  { at: 12.75, sunEl: 3.5, sunAz: 80, moonPow: 0, night: 0, stars: 0, milky: 0, cloud: [0.44, 1, 1300, 1300], cloud2: [4600, 1.1, 0.42, 0.42], seaA: [0.75, 0.9, 1], foam: 1 },
  { at: 13.3, sunEl: 24, sunAz: 62, mie: 0.7, seaA: [1.15, 1.15, 1.1], fog: [0.00012, 0.02, 0.00001, 0], sat: 1.2, bloom: 0.05, lamps: 0.1, foam: 1.25, windy: 1.6, gust: 0.8, deep: [0.008, 0.036, 0.048], scatter: [0.02, 0.17, 0.19] },
  { at: 14.1, sunEl: 27, sunAz: 58, mie: 0.7, foam: 1.25 },
  { at: 14.75, sunEl: 2, sunAz: -70, mie: 1.3, lamps: 0.7, seaA: [0.6, 0.8, 1], bloom: 0.07, cloud: [0.42, 1, 1400, 1100], night: 0.2 },
  { at: 15.3, sunEl: -8, sunAz: -76, lamps: 1, night: 0.8, moonPow: 0.13, moonAz: 150, moonEl: 34, stars: 0.6, milky: 0.05, fog: [0.0014, 0.025, 0.00003, 0], bloom: 0.09, seaA: [0.34, 0.62, 0.9], foam: 0.9 },
  { at: 16.3, sunEl: -26, night: 1, stars: 0.75 },
  { at: 18.45, cloud: [0.25, 0.8, 1600, 800], seaA: [0.34, 0.62, 0.9], stars: 0.8, milky: 0.06, moonPow: 0.12, gust: 0.8, fog: [0.0014, 0.025, 0.00003, 0], sway: 0.5, night: 1 },
  { at: 18.5, cloud: [0, 0.8, 1600, 800], seaA: [0.004, 0.018, 0.07], stars: 1.5, milky: 0.42, moonPow: 0, gust: 0, fog: [0.0002, 0.05, 0.000005, 0], sway: 0.15, night: 0.75, bloom: 0.08 },
  { at: 20.2, seaA: [0.004, 0.018, 0.07], stars: 1.5, milky: 0.42, gust: 0, sway: 0.2 },
  { at: 21.0, seaA: [0.05, 0.2, 0.5], stars: 1.1, milky: 0.26, gust: 0.7, lamps: 1 },
  { at: 21.69, sunEl: -26, sunAz: 11, night: 0.75, cloud: [0, 0.8, 1600, 800], stars: 1.1, milky: 0.26, seaA: [0.05, 0.2, 0.5], fog: [0.0002, 0.05, 0.000005, 0], mie: 1.3, sat: 1.12, bloom: 0.08, shafts: 0 },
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
  { at: 1.75, eye: [-4.6, 6.2, -96], target: [-5.6, 3.6, -150], fov: 42 },
  { at: 2.2, eye: [-5.35, 2.95, -145.2], target: [-4.55, 3.0, -160], fov: 38 },
  { at: 3.2, eye: [-5.1, 2.72, -146.6], target: [-4.1, 3.1, -160], fov: 36 },
]);
/** Alongside: relative to the ship, whose bow points to -z. */
const ALONGSIDE = new Track([
  { at: 3.2, eye: [-27.6, 2.72, 230], target: [-26.6, 3.1, 216], fov: 36, stick: 0 },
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
  { at: 7.3, eye: [0, -2.2, 410], target: [0, 1, 380], fov: 46, roll: -5 },
  { at: 7.75, eye: [0, -11, 418], target: [0, -5, 360], fov: 50, roll: 4 },
  { at: 8.3, eye: [0, -4.5, 420], target: [0, 9, 340], fov: 46, roll: 0 },
  { at: 8.62, eye: [0, 2.4, 420], target: [0, 26, 0], fov: 40, roll: 0 },
  { at: 9.4, eye: [-16, 5, 428], target: [0, 52, 0], fov: 38 },
  { at: 10.15, eye: [14, 6, 408], target: [0, 50, 0], fov: 38 },
  { at: 10.75, eye: [10, 5.5, 190], target: [0, 24, 0], fov: 38 },
  { at: 11.15, eye: [-8, 5, 104], target: [-1, 17.5, 0], fov: 38 },
  { at: 11.8, eye: [-52, 6.5, 76], target: [9, 17.5, 0], fov: 38 },
  { at: 12.5, eye: [-84, 9, 18], target: [0, 17, 10], fov: 38 },
  { at: 13.15, eye: [-66, 4.4, -44], target: [6, 19, 0], fov: 42 },
  { at: 14.1, eye: [-52, 3.6, -58], target: [5, 19.5, 0], fov: 42 },
  { at: 14.7, eye: [-46, 24, -56], target: [8, 18, 14], fov: 42 },
]);
const MIRROR = new Track([
  { at: 18.5, eye: [0, 1.15, 25], target: [0, 1.55, 0], fov: 36, roll: 0 },
  { at: 18.8, eye: [0, 1.0, 24], target: [0, 1.3, 0], fov: 36, roll: 0 },
  { at: 19.7, eye: [-1.4, 0.72, 22], target: [0, 0.72, 0], fov: 38, roll: 180 },
  { at: 20.15, eye: [-1.6, 0.72, 21], target: [0, 0.4, 0], fov: 38, roll: 180 },
]);
const RISE = new Track([
  { at: 20.15, eye: [-1.6, 0.72, 21], target: [0, 1.04, 0], fov: 38 },
  { at: 20.7, eye: [-3, 9, 34], target: [0, 5, -60], fov: 40 },
  { at: 21.3, eye: [-4, 34, 52], target: [0, 8, -190], fov: 42 },
  { at: 21.7, eye: [-4, 38, 50], target: [0, 12, -190], fov: 42 },
]);
const HOME = new Track([
  { at: 21.7, eye: [6.5, 3.5, -132], target: [-4, 3.6, -170], fov: 38 },
  { at: 22.8, eye: [0.6, 2.95, -141.6], target: [-4.2, 3.4, -170], fov: 38 },
]);

const SHIP_Z = new Track([
  { at: 0, z: -205 }, { at: 1.5, z: -262 }, { at: 2.2, z: -330 }, { at: 3.2, z: -376.6 }, { at: 3.7, z: -470 }, { at: 4.4, z: -780 }, { at: 5.5, z: -1700 }, { at: 7.3, z: -2300 },
]);

export class Film {
  constructor(stage, { fleet = 79 } = {}) {
    this.stage = stage;
    const { gl, q } = stage;
    this.stars = new Stars(gl);
    this.crowd = new Crowd(gl, q.crowd);
    this.bubbles = new Bubbles(gl);
    this.rain = new Rain(gl, stage.tier === 'low' ? 4000 : 9000);
    this.bolt = new Bolt(gl);
    this.gulls = new Gulls(gl);
    const top = at(LIGHTHOUSE, 0, 35.5, 0), a0 = -2.62;
    this.lines = TRAITS.map((word, i) => {
      const a = a0 + [-1.18, -0.62, 0.42, 0.92, 1.42][i], r = 41;
      return { word, from: top, to: at(LIGHTHOUSE, Math.cos(a) * r, 0.8, Math.sin(a) * r), start: 0.12 };
    });
    this.flags = new Flags(gl, this.lines);
    stage.passes = [this.stars, this.gulls, this.flags, this.crowd, this.rain, this.bolt, this.bubbles];
    this.travel = 0;
    this.fleetCount = fleet;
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
    this.fleet = this.#scatterFleet();
    this.complete = true;
  }

  /** One light per page, thinning toward the horizon. */
  #scatterFleet() {
    const R = rng(79), kinds = ['trawler', 'tug', 'trawler', 'research', 'freighter', 'trawler', 'boxes', 'ferry', 'trawler', 'tall'];
    return Array.from({ length: this.fleetCount }, (_, i) => {
      const t = (i + 0.5) / this.fleetCount, r = 90 + 1500 * Math.pow(t, 1.7), a = (R() - 0.5) * 1.5 * (1 - 0.25 * t) + 0.0;
      return { kind: kinds[Math.floor(R() * kinds.length)], pos: at(STILL, Math.sin(a) * r, 0, -Math.cos(a) * r), yaw: R() * TAU, on: 20.35 + 0.75 * Math.pow(t, 0.7) + R() * 0.1 };
    });
  }

  /** Everything the stage needs to draw this instant. */
  frame(p, t, dt = 0) {
    const v = SKY.at(clamp(p, 0, MARKS.end)), M = this.mesh, solids = [];
    v.sea = { a: v.seaA, b: v.seaB, chop: v.chop, foam: v.foam, gust: v.gust };
    v.flash = 0;
    v.crowd = null;
    v.beam = null;
    v.flags = 0;
    v.gulls = null;
    v.shadow = null;
    v.under = false;
    const add = (name, matrix, o = {}) => { if (M[name]) solids.push({ mesh: M[name], matrix, ...o }); };
    const wakes = { a: new Float32Array(8), b: new Float32Array(8) };
    const lamps = new Float32Array(16);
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
        const way = smooth(0.2, 2, p) * 0.6 + 0.4 * smooth(3, 4, p) + 0.35 * smooth(5.4, 6.2, p);
        wakes.a.set([x, shipZ, 0, L]); wakes.b.set([B, way, 0, 0]);
        if (p < 3.2) cam = HARBOUR.at(p);
        else {
          cam = ALONGSIDE.at(p);
          const o = [x, 0, lerp(SHIP_Z.at(3.2).z, shipZ, clamp(cam.stick * 1))];
          cam.eye = v3.add(cam.eye, o); cam.target = v3.add(cam.target, o);
        }
        v.shadow = p < 1.9 ? { at: [0, 6, -70], radius: 130 } : p < 3.5 ? { at: [GIRL[0], 1.6, GIRL[2]], radius: 7 } : { at: [x, 8, shipZ], radius: 84 };
        v.gulls = p < 5.9 ? (p < 3.3 ? { at: [6, 17, -190], range: [90, 16, 110], share: 0.5 } : { at: [x + 6, 21, shipZ + 4], range: [46, 16, 120], share: 1 }) : null;
      } else {
        const z = lerp(-560, -430, smooth(21.7, 22.8, p)) + 0, yaw = Math.PI + 0.10;
        add('unum', float(30, z, yaw, 124, 18, 0.6));
        wakes.a.set([30, z, -yaw, 124]); wakes.b.set([18, 0.7, 0, 0]);
        cam = HOME.at(p);
        v.shadow = { at: [GIRL[0], 1.6, GIRL[2]], radius: 7 };
        v.gulls = { at: [6, 18, -240], range: [90, 16, 90], share: 0.6 };
      }
      if (!home && p > 5.6) {
        // Storm: the camera is a swimmer, not a drone.
        water = ocean.heightAt(cam.eye[0], cam.eye[2]) * smooth(5.6, 6.2, p);
        const L = lightning(t, { at: [cam.eye[0] + 120, 0, cam.eye[2] - 700], spread: 520 });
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
        water = p > 8.2 ? ocean.heightAt(cam.eye[0], cam.eye[2]) : 0;
        cam.eye[1] += water;
        v.under = p < 8.72;
      }
      if (p < 11.6) {
        v.crowd = {
          at: O, rise: smooth(7.35, 8.9, p), gather: invert(8.75, 9.75, p), become: invert(10.2, 10.98, p),
          fade: 1 - smooth(11.0, 11.35, p), shape: [128, 26, 27.6, 1.6], spread: 440, gain: lerp(1, 1.5, smooth(10.2, 10.9, p)),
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
        const c = Math.cos(lag), q = Math.sin(lag);
        const E = [O[0] - c * 66 - q * 21, 27, O[2] - q * 66 + c * 21], T = [O[0] + c * 120 + q * 2, 11, O[2] + q * 120 - c * 2];
        const b = NIGHT.at(Math.min(p, 14.7)), k = smooth(14.3, 14.85, p);
        cam = { eye: v3.lerp(v3.add(b.eye, O), E, k), target: v3.lerp(v3.add(b.target, O), T, k), fov: lerp(b.fov, 40, k), roll: 0 };
        // At the end the beam comes round and looks straight at you.
        if (out > 0) { const back = Math.atan2(cam.eye[2] - O[2], cam.eye[0] - O[0]); az = lerp(az, nearest(back, az), out); power *= 1 + 3 * out; v.fadeWhite = smooth(18.32, 18.5, p); }
        JOBS.forEach((j, n) => {
          const a = BEARING(n), x = O[0] + Math.cos(a) * j.r, z = O[2] + Math.sin(a) * j.r, mesh = M[j.ship];
          if (!mesh || Math.abs(n - s) > 1.6) return;
          const yaw = -a - Math.PI / 2 + j.turn;
          add(j.ship, float(x, z, yaw, mesh.L, mesh.B));
          if (wakes.b[1] === 0) { wakes.a.set([x, z, -yaw, mesh.L]); wakes.b.set([mesh.B, 0.55, 0, 0]); }
          else if (wakes.b[5] === 0) { wakes.a.set([x, z, -yaw, mesh.L], 4); wakes.b.set([mesh.B, 0.55, 0, 0], 4); }
        });
      }
      if (p > 10.9) v.beam = { pos: at(O, 0, 29.7, 0), az, el: -0.052, power, width: 0.055, air: 0.020 * lit };
      const day = smooth(12.7, 12.95, p) * (1 - smooth(14.35, 14.7, p));
      v.flags = day > 0 ? smooth(12.8, 13.2, p) * (1 - smooth(14.3, 14.6, p)) * 1.01 : 0;
      if (p > 12.3 && p < 14.9) { v.gulls = { at: at(O, 6, 27, 8), range: [70, 26, 60], share: 0.8 }; v.shadow = { at: at(O, 0, 14, 0), radius: 48 }; }
    } else {
      /* ------------------------------------ the still night, and the lights */
      const O = STILL, flip = p < 20.15;
      cam = flip ? MIRROR.at(p) : RISE.at(p);
      cam.eye = v3.add(cam.eye, O); cam.target = v3.add(cam.target, O);
      add('dinghy', m4.trs([O[0], 0.02 + 0.015 * Math.sin(t * 0.8), O[2]], 2.05, 0.004 * Math.sin(t * 0.7), 0.012 * Math.sin(t * 0.55)));
      v.glow = 1.5;
      if (this.fleet && p > 20.2) {
        for (const f of this.fleet) {
          const on = smooth(f.on, f.on + 0.12, p);
          if (on <= 0) continue;
          const m = M[f.kind];
          add(f.kind, m4.trs([f.pos[0], lerp(-0.4, 0, on), f.pos[2]], f.yaw), { shadow: false, fade: on, boat: f });
        }
      }
      v.fadeWhite = 1 - smooth(18.5, 18.66, p);
    }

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
