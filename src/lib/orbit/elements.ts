import { EARTH_MU, MINUTES_PER_DAY, RAD, EARTH_RADIUS_KM } from "./constants";
import type { OrbitalElements } from "./types";

/** Semi-major axis (km) from mean motion in revolutions/day. */
export function semiMajorFromMeanMotion(meanMotion: number): number {
  const n = (meanMotion * 2 * Math.PI) / 86400;
  return Math.cbrt(EARTH_MU / (n * n));
}

export function meanMotionFromSemiMajor(a: number): number {
  const n = Math.sqrt(EARTH_MU / (a * a * a));
  return (n * 86400) / (2 * Math.PI);
}

export function deriveGeometry(el: OrbitalElements) {
  const a = semiMajorFromMeanMotion(el.meanMotion);
  return {
    semiMajorKm: a,
    perigeeKm: a * (1 - el.eccentricity) - EARTH_RADIUS_KM,
    apogeeKm: a * (1 + el.eccentricity) - EARTH_RADIUS_KM,
    periodMin: MINUTES_PER_DAY / el.meanMotion,
    altitudeKm: a - EARTH_RADIUS_KM,
  };
}

/** Orbital regime label used across the UI. */
export function regimeOf(altitudeKm: number, eccentricity: number): string {
  if (eccentricity > 0.2) return "HEO";
  if (altitudeKm < 2000) return "LEO";
  if (altitudeKm < 30000) return "MEO";
  if (altitudeKm < 37000) return "GEO";
  return "GEO+";
}

/** Ground-track helpers (WGS-84 spherical approximation, adequate for display). */
export function gmstDeg(ms: number): number {
  const jd = ms / 86400000 + 2440587.5;
  return (280.46061837 + 360.98564736629 * (jd - 2451545.0)) % 360;
}

export function toGeodetic(r: { x: number; y: number; z: number }, ms: number) {
  const radius = Math.sqrt(r.x * r.x + r.y * r.y + r.z * r.z);
  const lat = Math.asin(r.z / radius) * RAD;
  const lon = (((Math.atan2(r.y, r.x) * RAD - gmstDeg(ms)) % 360) + 540) % 360 - 180;
  return { lat, lon, altitudeKm: radius - EARTH_RADIUS_KM };
}

/** Format an orbital elements set as a compact human string. */
export function describeOrbit(el: OrbitalElements): string {
  const g = deriveGeometry(el);
  return `${regimeOf(g.altitudeKm, el.eccentricity)} · ${g.altitudeKm.toFixed(0)} km · ${el.inclination.toFixed(2)}°`;
}
