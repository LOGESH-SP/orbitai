/**
 * J2 secular (mean-element) propagator.
 *
 * Propagation model
 * -----------------
 * The state is carried as mean orbital elements. Secular perturbations from the
 * Earth's oblateness (J2) are applied analytically to the right ascension of the
 * ascending node, the argument of perigee and the mean anomaly, then the Kepler
 * problem is solved for the instantaneous position and velocity.
 *
 * This is the same modelling family used by SGP4's secular core and is accurate
 * to a few kilometres over a 24-72 h screening arc for LEO objects, which is the
 * regime OrbitAI screens. It is explicitly *not* a certified conjunction
 * assessment product: operational decisions require a full SGP4/HPOP fit to a
 * precision ephemeris. The engine surfaces that limitation in the UI.
 */

import { DEG, EARTH_J2, EARTH_MU, EARTH_RADIUS_KM, SECONDS_PER_DAY } from "./constants";
import type { OrbitalElements, StateVector } from "./types";
import { add, cross, dot, length, normalize, scale, sub, vec, type Vec3 } from "./vec";

function solveKepler(meanAnomaly: number, e: number): number {
  let m = meanAnomaly % (2 * Math.PI);
  if (m < 0) m += 2 * Math.PI;
  let E = e < 0.8 ? m : Math.PI;
  for (let i = 0; i < 24; i += 1) {
    const f = E - e * Math.sin(E) - m;
    const fp = 1 - e * Math.cos(E);
    const d = f / fp;
    E -= d;
    if (Math.abs(d) < 1e-12) break;
  }
  return E;
}

/** Propagate mean elements by `minutes` and return the inertial state vector. */
export function propagateElements(el: OrbitalElements, minutes: number): StateVector {
  const n0 = (el.meanMotion * 2 * Math.PI) / SECONDS_PER_DAY; // rad/s
  const a = Math.cbrt(EARTH_MU / (n0 * n0));
  const e = Math.min(Math.max(el.eccentricity, 0), 0.999);
  const i = el.inclination * DEG;
  const p = a * (1 - e * e);
  const t = minutes * 60; // seconds

  const precession = 1.5 * EARTH_J2 * (EARTH_RADIUS_KM / p) ** 2 * n0;
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);

  const raanDot = -precession * cosI;
  const argpDot = 0.5 * precession * (5 * cosI * cosI - 1);
  const meanAnomalyRate =
    n0 * (1 + 0.75 * EARTH_J2 * (EARTH_RADIUS_KM / p) ** 2 * Math.sqrt(1 - e * e) * (3 * cosI * cosI - 1));

  const raan = el.raan * DEG + raanDot * t;
  const argp = el.argPerigee * DEG + argpDot * t;
  const M = el.meanAnomaly * DEG + meanAnomalyRate * t;

  const E = solveKepler(M, e);
  const cosE = Math.cos(E);
  const sinE = Math.sin(E);
  const r = a * (1 - e * cosE);
  const nu = Math.atan2(Math.sqrt(1 - e * e) * sinE, cosE - e);

  // Perifocal frame.
  const xp = r * Math.cos(nu);
  const yp = r * Math.sin(nu);
  const sqrtMuP = Math.sqrt(EARTH_MU / p);
  const vxp = -sqrtMuP * Math.sin(nu);
  const vyp = sqrtMuP * (e + Math.cos(nu));

  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosW = Math.cos(argp);
  const sinW = Math.sin(argp);

  const r11 = cosO * cosW - sinO * sinW * cosI;
  const r12 = -cosO * sinW - sinO * cosW * cosI;
  const r21 = sinO * cosW + cosO * sinW * cosI;
  const r22 = -sinO * sinW + cosO * cosW * cosI;
  const r31 = sinW * sinI;
  const r32 = cosW * sinI;

  return {
    r: {
      x: r11 * xp + r12 * yp,
      y: r21 * xp + r22 * yp,
      z: r31 * xp + r32 * yp,
    },
    v: {
      x: r11 * vxp + r12 * vyp,
      y: r21 * vxp + r22 * vyp,
      z: r31 * vxp + r32 * vyp,
    },
  };
}

/** Convert an inertial state vector into mean elements at the given epoch. */
export function stateToElements(rv: StateVector, epochMs: number): OrbitalElements {
  const { r, v } = rv;
  const rMag = length(r);
  const vMag = length(v);
  const h = cross(r, v);
  const hMag = length(h);
  const nNode = vec(-h.y, h.x, 0); // node vector k x h
  const nMag = length(nNode);

  const energy = (vMag * vMag) / 2 - EARTH_MU / rMag;
  const a = -EARTH_MU / (2 * energy);
  const eVec = scale(sub(scale(r, vMag * vMag - EARTH_MU / rMag), scale(v, dot(r, v))), 1 / EARTH_MU);
  const e = length(eVec);

  const inclination = Math.acos(Math.min(1, Math.max(-1, h.z / hMag)));
  let raan = nMag > 1e-9 ? Math.atan2(nNode.y, nNode.x) : 0;
  let argPerigee = 0;
  if (nMag > 1e-9 && e > 1e-9) {
    argPerigee = Math.acos(Math.min(1, Math.max(-1, dot(nNode, eVec) / (nMag * e))));
    if (eVec.z < 0) argPerigee = 2 * Math.PI - argPerigee;
  }
  let nu = 0;
  if (e > 1e-9) {
    nu = Math.acos(Math.min(1, Math.max(-1, dot(eVec, r) / (e * rMag))));
    if (dot(r, v) < 0) nu = 2 * Math.PI - nu;
  } else {
    // Circular: measure true anomaly from the node vector.
    const ref = nMag > 1e-9 ? nNode : vec(1, 0, 0);
    nu = Math.acos(Math.min(1, Math.max(-1, dot(ref, r) / (nMag > 1e-9 ? nMag * rMag : rMag))));
    if (r.z < 0) nu = 2 * Math.PI - nu;
  }

  // True anomaly -> eccentric -> mean anomaly.
  const E = 2 * Math.atan2(Math.sqrt(Math.max(0, 1 - e)) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
  const M = E - e * Math.sin(E);

  const norm = (rad: number) => ((rad * 180) / Math.PI + 360) % 360;

  return {
    epoch: new Date(epochMs).toISOString(),
    inclination: norm(inclination),
    raan: norm(raan),
    eccentricity: e,
    argPerigee: norm(argPerigee),
    meanAnomaly: norm(M),
    meanMotion: meanMotionFromA(a),
  };
}

export function meanMotionFromA(a: number): number {
  const n = Math.sqrt(EARTH_MU / (a * a * a));
  return (n * SECONDS_PER_DAY) / (2 * Math.PI);
}

export function velocityMagnitude(el: OrbitalElements, minutes = 0): number {
  return length(propagateElements(el, minutes).v);
}

/** Osculating state -> unit vectors of the local frame (radial, along-track, cross-track). */
export function localFrame(rv: StateVector) {
  const radial = normalize(rv.r);
  const along = normalize(sub(rv.v, scale(radial, dot(rv.v, radial))));
  const crossTrack = normalize(cross(radial, along));
  return { radial, along, crossTrack };
}

/** Apply an impulsive burn at a given epoch and return the new mean elements. */
export function applyImpulse(
  el: OrbitalElements,
  epochMs: number,
  burnAtMs: number,
  deltaV: Vec3,
): { elements: OrbitalElements; burnState: StateVector } {
  const minutes = (burnAtMs - epochMs) / 60000;
  const pre = propagateElements(el, minutes);
  const post: StateVector = { r: pre.r, v: add(pre.v, deltaV) };
  return { elements: stateToElements(post, burnAtMs), burnState: post };
}

/** Sample one full revolution of an orbit for drawing (inertial, km). */
export function sampleOrbit(el: OrbitalElements, samples = 160): Vec3[] {
  const points: Vec3[] = [];
  const a = Math.cbrt(EARTH_MU / ((el.meanMotion * 2 * Math.PI / 86400) ** 2));
  const e = el.eccentricity;
  const i = el.inclination * DEG;
  const raan = el.raan * DEG;
  const argp = el.argPerigee * DEG;
  const cosO = Math.cos(raan);
  const sinO = Math.sin(raan);
  const cosW = Math.cos(argp);
  const sinW = Math.sin(argp);
  const cosI = Math.cos(i);
  const sinI = Math.sin(i);
  for (let s = 0; s <= samples; s += 1) {
    const nu = (s / samples) * 2 * Math.PI;
    const rr = (a * (1 - e * e)) / (1 + e * Math.cos(nu));
    const xp = rr * Math.cos(nu);
    const yp = rr * Math.sin(nu);
    points.push({
      x: (cosO * cosW - sinO * sinW * cosI) * xp + (-cosO * sinW - sinO * cosW * cosI) * yp,
      y: (sinO * cosW + cosO * sinW * cosI) * xp + (-sinO * sinW + cosO * cosW * cosI) * yp,
      z: sinW * sinI * xp + cosW * sinI * yp,
    });
  }
  return points;
}
