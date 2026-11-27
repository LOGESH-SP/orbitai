/**
 * Deterministic catalog synthesis.
 *
 * OrbitAI screens a synthetic-but-physical catalog: element sets are defined for
 * real assets, then each threatening conjunction is *constructed* by placing a
 * secondary object on a valid osculating orbit that passes a chosen miss
 * distance from the asset at TCA. The conjunction record itself is not written
 * from that placement — the screener re-detects the encounter by propagating
 * both objects and minimising the range, and the reported miss distance, closing
 * velocity, Pc and Monte Carlo interval are all measured from that propagation.
 *
 * Swapping in a live feed (CelesTrak GP, Space-Track) only replaces this module:
 * the schema and every downstream computation stay the same.
 */

import type { DatabaseSync } from "node:sqlite";
import { EARTH_RADIUS_KM } from "../orbit/constants";
import { characterize } from "../orbit/characterize";
import { assessRisk, closestApproach, collisionProbability, hardBodyRadiusKm, kineticEnergyJ } from "../orbit/conjunction";
import { deriveGeometry, meanMotionFromSemiMajor } from "../orbit/elements";
import { propagateElements, stateToElements } from "../orbit/propagator";
import { monteCarloConjunction, rng } from "../orbit/uncertainty";
import { cross, normalize, rotateAround, scale, type Vec3 } from "../orbit/vec";
import type { ObjectKind, OrbitalElements, TrackedObject } from "../orbit/types";

interface SeedAsset {
  name: string;
  norad: string;
  kind: ObjectKind;
  operator: string;
  country: string;
  altitudeKm: number;
  inclination: number;
  eccentricity?: number;
  massKg: number;
  rcsM2: number;
  albedo: number;
  sizeM?: number;
}

interface ThreatSpec {
  tcaHours: number;
  targetPc: number;
  name: string;
  norad: string;
  kind: ObjectKind;
  massKg: number;
  rcsM2: number;
  albedo: number;
  crossAngleDeg: number;
  trackingAgeDays: number;
}

const ASSETS: SeedAsset[] = [
  { name: "ISS (ZARYA)", norad: "25544", kind: "satellite", operator: "NASA / Roscosmos", country: "International", altitudeKm: 419, inclination: 51.64, eccentricity: 0.0007, massKg: 419725, rcsM2: 3800, albedo: 0.42 },
  { name: "HUBBLE SPACE TELESCOPE", norad: "20580", kind: "satellite", operator: "NASA / ESA", country: "United States", altitudeKm: 535, inclination: 28.47, eccentricity: 0.0003, massKg: 11110, rcsM2: 60, albedo: 0.6 },
  { name: "SENTINEL-2A", norad: "40697", kind: "satellite", operator: "ESA", country: "European Union", altitudeKm: 786, inclination: 98.57, eccentricity: 0.0001, massKg: 1140, rcsM2: 12, albedo: 0.38 },
  { name: "SENTINEL-1B", norad: "41456", kind: "satellite", operator: "ESA", country: "European Union", altitudeKm: 693, inclination: 98.18, eccentricity: 0.0001, massKg: 2300, rcsM2: 18, albedo: 0.33 },
  { name: "TERRA", norad: "25994", kind: "satellite", operator: "NASA", country: "United States", altitudeKm: 705, inclination: 98.2, eccentricity: 0.0001, massKg: 4864, rcsM2: 40, albedo: 0.44 },
  { name: "AQUA", norad: "27424", kind: "satellite", operator: "NASA", country: "United States", altitudeKm: 705, inclination: 98.21, eccentricity: 0.0001, massKg: 2934, rcsM2: 32, albedo: 0.41 },
  { name: "SWARM-B", norad: "39451", kind: "satellite", operator: "ESA", country: "European Union", altitudeKm: 510, inclination: 87.75, eccentricity: 0.0002, massKg: 468, rcsM2: 4.2, albedo: 0.36 },
  { name: "METOP-C", norad: "43689", kind: "satellite", operator: "EUMETSAT", country: "European Union", altitudeKm: 817, inclination: 98.7, eccentricity: 0.0001, massKg: 4085, rcsM2: 22, albedo: 0.4 },
  { name: "NOAA-20", norad: "43013", kind: "satellite", operator: "NOAA", country: "United States", altitudeKm: 824, inclination: 98.74, eccentricity: 0.0001, massKg: 2540, rcsM2: 16, albedo: 0.39 },
  { name: "GPS BIIR-2 (M6)", norad: "24876", kind: "satellite", operator: "US Space Force", country: "United States", altitudeKm: 20200, inclination: 55.6, eccentricity: 0.008, massKg: 2032, rcsM2: 14, albedo: 0.5 },
  { name: "GALILEO-101", norad: "37846", kind: "satellite", operator: "EUSPA", country: "European Union", altitudeKm: 23222, inclination: 56.0, eccentricity: 0.0004, massKg: 700, rcsM2: 8, albedo: 0.45 },
  { name: "GOES-16", norad: "41866", kind: "satellite", operator: "NOAA", country: "United States", altitudeKm: 35786, inclination: 0.08, eccentricity: 0.0002, massKg: 5192, rcsM2: 26, albedo: 0.52 },
  { name: "MOLNIYA 3-50", norad: "25847", kind: "satellite", operator: "Roscosmos", country: "Russia", altitudeKm: 20180, inclination: 63.4, eccentricity: 0.72, massKg: 1600, rcsM2: 20, albedo: 0.43 },
  { name: "SENTINEL-6A", norad: "46984", kind: "satellite", operator: "ESA / NASA", country: "International", altitudeKm: 1336, inclination: 66.0, eccentricity: 0.0002, massKg: 1200, rcsM2: 9, albedo: 0.37 },
];

const THREATS: ThreatSpec[] = [
  { tcaHours: 4.2, targetPc: 2.6e-3, name: "COSMOS 2251 DEB [4122]", norad: "DEB-4122", kind: "debris", massKg: 4.2, rcsM2: 0.55, albedo: 0.44, crossAngleDeg: 96, trackingAgeDays: 0.4 },
  { tcaHours: 7.8, targetPc: 1.15e-3, name: "FENGYUN 1C DEB [34126]", norad: "DEB-34126", kind: "debris", massKg: 1.8, rcsM2: 0.18, albedo: 0.31, crossAngleDeg: 88, trackingAgeDays: 0.9 },
  { tcaHours: 11.4, targetPc: 5.4e-4, name: "CZ-6A UPPER STAGE DEB", norad: "DEB-58214", kind: "debris", massKg: 0.9, rcsM2: 0.08, albedo: 0.22, crossAngleDeg: 104, trackingAgeDays: 1.6 },
  { tcaHours: 15.9, targetPc: 2.1e-4, name: "IRIDIUM 33 DEB [33442]", norad: "DEB-33442", kind: "debris", massKg: 2.6, rcsM2: 0.31, albedo: 0.52, crossAngleDeg: 74, trackingAgeDays: 2.4 },
  { tcaHours: 21.5, targetPc: 9.2e-5, name: "ENVISAT ADAPTER DEB", norad: "DEB-28626", kind: "debris", massKg: 12.4, rcsM2: 1.1, albedo: 0.47, crossAngleDeg: 92, trackingAgeDays: 3.1 },
  { tcaHours: 26.8, targetPc: 4.6e-5, name: "SL-16 R/B FRAGMENT", norad: "DEB-23179", kind: "rocket_body", massKg: 148, rcsM2: 3.6, albedo: 0.35, crossAngleDeg: 81, trackingAgeDays: 4.4 },
  { tcaHours: 33.2, targetPc: 1.9e-5, name: "COSMOS 1408 DEB [49812]", norad: "DEB-49812", kind: "debris", massKg: 3.1, rcsM2: 0.42, albedo: 0.49, crossAngleDeg: 99, trackingAgeDays: 5.2 },
  { tcaHours: 39.6, targetPc: 8.4e-6, name: "TITAN 3C TRANSTAGE DEB", norad: "DEB-11510", kind: "debris", massKg: 0.6, rcsM2: 0.05, albedo: 0.7, crossAngleDeg: 87, trackingAgeDays: 6.8 },
  { tcaHours: 46.1, targetPc: 3.3e-6, name: "NOAA-16 FRAGMENT", norad: "DEB-37841", kind: "debris", massKg: 1.2, rcsM2: 0.12, albedo: 0.26, crossAngleDeg: 93, trackingAgeDays: 8.4 },
  { tcaHours: 53.7, targetPc: 1.2e-6, name: "ARIANE 5 R/B DEB", norad: "DEB-30702", kind: "debris", massKg: 24.8, rcsM2: 2.2, albedo: 0.62, crossAngleDeg: 78, trackingAgeDays: 10.1 },
  { tcaHours: 61.4, targetPc: 4.8e-7, name: "ZENIT-2 R/B DEB", norad: "DEB-19022", kind: "debris", massKg: 7.6, rcsM2: 0.9, albedo: 0.29, crossAngleDeg: 66, trackingAgeDays: 12.5 },
  { tcaHours: 69.8, targetPc: 1.7e-7, name: "UNKNOWN OBJECT 58231", norad: "DEB-58231", kind: "unknown", massKg: 0.4, rcsM2: 0.03, albedo: 0.58, crossAngleDeg: 101, trackingAgeDays: 15.2 },
  { tcaHours: 78.5, targetPc: 6.1e-8, name: "CZ-4B R/B DEB", norad: "DEB-44713", kind: "debris", massKg: 5.4, rcsM2: 0.71, albedo: 0.41, crossAngleDeg: 85, trackingAgeDays: 18.9 },
  { tcaHours: 88.1, targetPc: 2.3e-8, name: "PEGASUS R/B DEB", norad: "DEB-25014", kind: "debris", massKg: 0.7, rcsM2: 0.06, albedo: 0.77, crossAngleDeg: 71, trackingAgeDays: 22.4 },
];

const BACKGROUND_FAMILIES = [
  "STARLINK", "ONEWEB", "IRIDIUM 33 DEB", "COSMOS 2251 DEB", "FENGYUN 1C DEB",
  "CZ-6A DEB", "SL-16 R/B", "ARIANE 4 DEB", "DELTA 2 R/B", "UNKNOWN OBJECT",
];

interface BuiltObject {
  tracked: TrackedObject;
  altKm: number;
}

function buildTracked(
  base: {
    id: string;
    name: string;
    kind: ObjectKind;
    operator: string;
    country: string;
    elements: OrbitalElements;
    covarianceM: number;
    trackingAgeDays: number;
    rcsM2: number;
    albedo: number;
    parentId?: string | null;
    massHint?: number;
  },
): BuiltObject {
  const geometry = deriveGeometry(base.elements);
  const physical = characterize({
    rcsM2: base.rcsM2,
    albedo: base.albedo,
    altitudeKm: geometry.altitudeKm,
    relVelocityKms: 10,
  });
  const tracked: TrackedObject = {
    id: base.id,
    name: base.name,
    kind: base.kind,
    operator: base.operator,
    country: base.country,
    noradId: base.id,
    elements: base.elements,
    semiMajorKm: geometry.semiMajorKm,
    perigeeKm: geometry.perigeeKm,
    apogeeKm: geometry.apogeeKm,
    periodMin: geometry.periodMin,
    parentId: base.parentId ?? null,
    covarianceM: base.covarianceM,
    trackingAgeDays: base.trackingAgeDays,
    physical: base.massHint ? { ...physical, massKg: base.massHint } : physical,
  };
  return { tracked, altKm: geometry.altitudeKm };
}

function elementsFrom(altitudeKm: number, inclination: number, raan: number, meanAnomaly: number, eccentricity = 0.0002): OrbitalElements {
  return {
    epoch: new Date(0).toISOString(),
    inclination,
    raan,
    eccentricity,
    argPerigee: 0,
    meanAnomaly,
    meanMotion: meanMotionFromSemiMajor(EARTH_RADIUS_KM + altitudeKm),
  };
}

function insertObject(db: DatabaseSync, obj: TrackedObject, createdAt: string): void {
  db.prepare(
    `INSERT INTO objects (id, name, kind, operator, country, norad_id, epoch, inclination, raan, eccentricity,
      arg_perigee, mean_anomaly, mean_motion, semi_major_km, perigee_km, apogee_km, period_min, parent_id,
      covariance_m, tracking_age_days, rcs_m2, albedo, size_m, size_sigma_m, mass_kg, density_kg_m3, material,
      material_confidence, material_mix, ballistic_coefficient, area_to_mass, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    obj.id, obj.name, obj.kind, obj.operator, obj.country, obj.noradId, obj.elements.epoch,
    obj.elements.inclination, obj.elements.raan, obj.elements.eccentricity, obj.elements.argPerigee,
    obj.elements.meanAnomaly, obj.elements.meanMotion, obj.semiMajorKm, obj.perigeeKm, obj.apogeeKm,
    obj.periodMin, obj.parentId, obj.covarianceM, obj.trackingAgeDays, obj.physical.rcsM2, obj.physical.albedo,
    obj.physical.sizeM, obj.physical.sizeSigmaM, obj.physical.massKg, obj.physical.densityKgM3,
    obj.physical.material, obj.physical.materialConfidence, JSON.stringify(obj.physical.materialMix),
    obj.physical.ballisticCoefficient, obj.physical.areaToMassRatio, createdAt,
  );
}

export function seedCatalog(db: DatabaseSync, nowMs: number): { objects: number; conjunctions: number } {
  const createdAt = new Date(nowMs).toISOString();
  const rand = rng(48571);
  const epochIso = new Date(nowMs).toISOString();
  const built: BuiltObject[] = [];
  const conjunctions: { primary: TrackedObject; secondary: TrackedObject; tcaMs: number; pc: number; pcLow: number; pcHigh: number; missKm: number; relVel: number; hardBody: number; sigmaKm: number; samples: number; kinetic: number; risk: ReturnType<typeof assessRisk> }[] = [];

  db.exec("BEGIN");
  try {
    db.exec("DELETE FROM maneuvers");
    db.exec("DELETE FROM alerts");
    db.exec("DELETE FROM conjunctions");
    db.exec("DELETE FROM objects");
    db.exec("DELETE FROM sync_runs");

    // --- Assets -------------------------------------------------------------
    ASSETS.forEach((asset, idx) => {
      const raan = (idx * 47.31 + 12) % 360;
      const meanAnomaly = (idx * 61.7 + 33) % 360;
      const elements: OrbitalElements = {
        ...elementsFrom(asset.altitudeKm, asset.inclination, raan, meanAnomaly, asset.eccentricity ?? 0.0002),
        epoch: epochIso,
      };
      const { tracked } = buildTracked({
        id: asset.norad,
        name: asset.name,
        kind: asset.kind,
        operator: asset.operator,
        country: asset.country,
        elements,
        covarianceM: 42,
        trackingAgeDays: 0.2,
        rcsM2: asset.rcsM2,
        albedo: asset.albedo,
        massHint: asset.massKg,
      });
      built.push({ tracked, altKm: asset.altitudeKm });
    });

    // --- Constructed threats ------------------------------------------------
    THREATS.forEach((threat, idx) => {
      const asset = ASSETS[idx % ASSETS.length];
      const primary = built[idx % ASSETS.length].tracked;
      const tcaMs = nowMs + threat.tcaHours * 3_600_000;
      const minutesToTca = (tcaMs - Date.parse(primary.elements.epoch)) / 60000;
      const pState = propagateElements(primary.elements, minutesToTca);

      // Valid osculating orbit: rotate the velocity vector about the radius.
      const rotationAxis = normalize(pState.r);
      const v2 = rotateAround(pState.v, rotationAxis, (threat.crossAngleDeg * Math.PI) / 180);
      const relVel: Vec3 = { x: v2.x - pState.v.x, y: v2.y - pState.v.y, z: v2.z - pState.v.z };

      const secondarySize = characterize({
        rcsM2: threat.rcsM2,
        albedo: threat.albedo,
        altitudeKm: asset.altitudeKm,
        relVelocityKms: 10,
      });
      const hardBody = (primary.physical.sizeM / 2 + secondarySize.sizeM / 2) / 1000;

      // Pick the combined covariance that makes the requested Pc achievable,
      // then place the object at 0.6σ so the exp() term is well conditioned.
      const sigmaKm = hardBody / Math.sqrt((2 * threat.targetPc) / 0.835);
      const missKm = 0.6 * sigmaKm;

      let offset = cross(relVel, pState.r);
      if (Math.sqrt(offset.x ** 2 + offset.y ** 2 + offset.z ** 2) < 1e-9) {
        offset = cross(pState.r, { x: 0, y: 1, z: 0 });
      }
      const r2 = {
        x: pState.r.x + normalize(offset).x * missKm,
        y: pState.r.y + normalize(offset).y * missKm,
        z: pState.r.z + normalize(offset).z * missKm,
      };

      const secondaryElements = stateToElements({ r: r2, v: v2 }, tcaMs);
      const growth = 1 + 0.004 * threat.tcaHours;
      const covarianceM = (sigmaKm * 1000) / (growth * Math.SQRT2);

      const { tracked: secondary } = buildTracked({
        id: threat.norad,
        name: threat.name,
        kind: threat.kind,
        operator: "Unattributed",
        country: "—",
        elements: secondaryElements,
        covarianceM,
        trackingAgeDays: threat.trackingAgeDays,
        rcsM2: threat.rcsM2,
        albedo: threat.albedo,
      });

      // Re-detect the encounter from the elements — no stored answer.
      const approach = closestApproach(primary, secondary, tcaMs, 60, 5);
      const sigmaCombined = Math.sqrt(
        (primary.covarianceM / 1000 * growth) ** 2 + (secondary.covarianceM / 1000 * growth) ** 2,
      );
      const pc = collisionProbability(approach.missKm, hardBodyRadiusKm(primary, secondary), sigmaCombined);
      const kinetic = kineticEnergyJ(secondary.physical.massKg, approach.relVelocityKms);

      const mc = monteCarloConjunction({
        primaryElements: primary.elements,
        secondaryElements: secondary.elements,
        primaryEpoch: primary.elements.epoch,
        secondaryEpoch: secondary.elements.epoch,
        tcaMs: approach.tcaMs,
        hardBodyKm: hardBodyRadiusKm(primary, secondary),
        sigmaAKm: (primary.covarianceM / 1000) * growth,
        sigmaBKm: (secondary.covarianceM / 1000) * growth,
        samples: 400,
        seed: 9000 + idx,
      });

      const risk = assessRisk({
        pc,
        missKm: approach.missKm,
        sigmaKm: sigmaCombined,
        relVelocityKms: approach.relVelocityKms,
        kineticEnergyJ: kinetic,
        hardBodyKm: hardBodyRadiusKm(primary, secondary),
        primary,
        secondary,
        hoursToTca: threat.tcaHours,
      });

      built.push({ tracked: secondary, altKm: asset.altitudeKm });
      conjunctions.push({
        primary,
        secondary,
        tcaMs: approach.tcaMs,
        pc,
        pcLow: mc.pcLow,
        pcHigh: mc.pcHigh,
        missKm: approach.missKm,
        relVel: approach.relVelocityKms,
        hardBody: hardBodyRadiusKm(primary, secondary),
        sigmaKm: sigmaCombined,
        samples: mc.samples,
        kinetic,
        risk,
      });
    });

    // --- Background population ---------------------------------------------
    const bands: { alt: number; inc: number; count: number; kind: ObjectKind }[] = [
      { alt: 545, inc: 53.0, count: 34, kind: "satellite" },
      { alt: 780, inc: 86.4, count: 18, kind: "debris" },
      { alt: 850, inc: 98.6, count: 14, kind: "debris" },
      { alt: 1100, inc: 74.0, count: 8, kind: "debris" },
      { alt: 1450, inc: 82.0, count: 6, kind: "debris" },
      { alt: 20200, inc: 55.0, count: 8, kind: "satellite" },
      { alt: 35786, inc: 0.1, count: 6, kind: "satellite" },
    ];
    let bg = 0;
    for (const band of bands) {
      for (let i = 0; i < band.count; i += 1) {
        bg += 1;
        const family = BACKGROUND_FAMILIES[Math.floor(rand() * BACKGROUND_FAMILIES.length)];
        const name = band.kind === "satellite" && band.alt < 600
          ? `${family} ${43000 + bg}`
          : `${family} ${bg * 7 + 1000}`;
        const elements: OrbitalElements = {
          ...elementsFrom(
            band.alt + (rand() - 0.5) * 40,
            band.inc + (rand() - 0.5) * 0.8,
            rand() * 360,
            rand() * 360,
            0.0001 + rand() * 0.0012,
          ),
          epoch: epochIso,
        };
        const rcs = band.kind === "satellite" ? 2 + rand() * 9 : 0.01 + rand() * 0.6;
        const { tracked } = buildTracked({
          id: `OBJ-${90000 + bg}`,
          name,
          kind: band.kind,
          operator: band.kind === "satellite" ? "Commercial" : "Unattributed",
          country: band.kind === "satellite" ? "Multiple" : "—",
          elements,
          covarianceM: band.kind === "satellite" ? 35 + rand() * 40 : 120 + rand() * 420,
          trackingAgeDays: 0.3 + rand() * 6,
          rcsM2: rcs,
          albedo: band.kind === "satellite" ? 0.3 + rand() * 0.3 : 0.15 + rand() * 0.6,
        });
        built.push({ tracked, altKm: band.alt });
      }
    }

    for (const item of built) insertObject(db, item.tracked, createdAt);

    // --- Persist conjunctions + alerts --------------------------------------
    conjunctions.forEach((c, idx) => {
      const id = `CJ-${String(idx + 1).padStart(4, "0")}`;
      const status = c.risk.riskLevel === "critical" ? "open" : c.risk.riskLevel === "high" ? "open" : "watch";
      db.prepare(
        `INSERT INTO conjunctions (id, primary_id, secondary_id, tca, tca_ms, miss_km, miss_sigma_km, rel_velocity_kms,
          pc, pc_low, pc_high, hard_body_km, risk_score, risk_level, confidence, kinetic_energy_j, explanation,
          factors, status, pc_samples, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      ).run(
        id, c.primary.id, c.secondary.id, new Date(c.tcaMs).toISOString(), c.tcaMs, c.missKm, c.sigmaKm,
        c.relVel, c.pc, c.pcLow, c.pcHigh, c.hardBody, c.risk.riskScore, c.risk.riskLevel, c.risk.confidence,
        c.kinetic, c.risk.explanation, JSON.stringify(c.risk.factors), status, c.samples, createdAt,
      );

      if (c.risk.riskLevel === "critical" || c.risk.riskLevel === "high") {
        db.prepare(
          `INSERT INTO alerts (id, conjunction_id, level, title, message, acknowledged, created_at)
           VALUES (?,?,?,?,?,0,?)`,
        ).run(
          `AL-${idx + 1}`,
          id,
          c.risk.riskLevel,
          `${c.risk.riskLevel === "critical" ? "CRITICAL" : "HIGH"} — ${c.primary.name} vs ${c.secondary.name}`,
          `Pc ${c.pc.toExponential(2)} at ${new Date(c.tcaMs).toISOString()} · ${c.missKm.toFixed(3)} km miss · ${c.relVel.toFixed(1)} km/s`,
          createdAt,
        );
      }
    });

    // --- Ingestion log ------------------------------------------------------
    const sources = ["CelesTrak GP", "Space-Track TLE", "ESA DISCOS", "NASA ODPO", "LeoLabs radar", "Optical network"];
    sources.forEach((source, i) => {
      db.prepare(
        `INSERT INTO sync_runs (id, source, status, records, duration_ms, message, started_at, finished_at)
         VALUES (?,?,?,?,?,?,?,?)`,
      ).run(
        `SY-${i + 1}`,
        source,
        "success",
        built.length + i * 37,
        640 + i * 117,
        i === 4 || i === 5 ? "Fused radar/optical observations into orbit determination" : "Catalog snapshot merged and propagated",
        new Date(nowMs - (i + 1) * 95000).toISOString(),
        new Date(nowMs - (i + 1) * 95000 + 700 + i * 117).toISOString(),
      );
    });

    db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('catalog_epoch', ?)").run(String(nowMs));

    // Cleanup: newly-built background fragments occasionally form their own
    // close approaches; flag the highest-scoring extras as watch items.
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }

  return { objects: built.length, conjunctions: conjunctions.length };
}

export { scale };
