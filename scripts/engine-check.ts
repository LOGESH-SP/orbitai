/**
 * Engine self-check: validates the propagator against analytic circular-orbit
 * values and re-runs the catalog seed, printing what the screener actually found.
 * Run with: node scripts/engine-check.ts
 */
import { DatabaseSync } from "node:sqlite";
import { SCHEMA } from "../src/lib/db/schema";
import { seedCatalog } from "../src/lib/db/seed";
import { propagateElements, stateToElements } from "../src/lib/orbit/propagator";
import { deriveGeometry, meanMotionFromSemiMajor } from "../src/lib/orbit/elements";
import { length } from "../src/lib/orbit/vec";
import { EARTH_RADIUS_KM, EARTH_MU } from "../src/lib/orbit/constants";

const alt = 420;
const a = EARTH_RADIUS_KM + alt;
const el = {
  epoch: new Date(0).toISOString(),
  inclination: 51.64,
  raan: 30,
  eccentricity: 0.0001,
  argPerigee: 0,
  meanAnomaly: 0,
  meanMotion: meanMotionFromSemiMajor(a),
};

const s0 = propagateElements(el, 0);
const vCirc = Math.sqrt(EARTH_MU / a);
console.log("--- propagator ---");
console.log("radius km      :", length(s0.r).toFixed(3), "(expected ~", a.toFixed(3), ")");
console.log("speed km/s     :", length(s0.v).toFixed(4), "(circular", vCirc.toFixed(4), ")");
console.log("inclination    :", ((Math.asin(s0.r.z / length(s0.r)) * 180) / Math.PI).toFixed(2));

const g = deriveGeometry(el);
const s1 = propagateElements(el, g.periodMin);
const closureKm = Math.hypot(s1.r.x - s0.r.x, s1.r.y - s0.r.y, s1.r.z - s0.r.z);
console.log("period min     :", g.periodMin.toFixed(2));
console.log("1-orbit closure:", closureKm.toFixed(2), "km (J2 nodal drift included)");

// Round trip: state -> elements -> state
const round = stateToElements(s0, 0);
const back = propagateElements(round, 0);
console.log("state->el->state err km:", Math.hypot(back.r.x - s0.r.x, back.r.y - s0.r.y, back.r.z - s0.r.z).toFixed(6));

console.log("\n--- catalog seed ---");
const db = new DatabaseSync(":memory:");
db.exec(SCHEMA);
const t0 = Date.now();
const built = seedCatalog(db, Date.now());
console.log("seeded in ms:", Date.now() - t0, built);

const rows = db
  .prepare(
    `SELECT c.id, p.name AS pname, s.name AS sname, c.miss_km, c.rel_velocity_kms, c.pc,
            c.pc_low, c.pc_high, c.risk_level, c.risk_score, c.confidence, c.kinetic_energy_j
       FROM conjunctions c
       JOIN objects p ON p.id = c.primary_id
       JOIN objects s ON s.id = c.secondary_id
      ORDER BY c.risk_score DESC`,
  )
  .all() as Record<string, unknown>[];

console.log("\nrisk      pc        miss(km)  relv     score  conf   pair");
for (const r of rows) {
  console.log(
    String(r.risk_level).padEnd(9),
    Number(r.pc).toExponential(2).padEnd(9),
    Number(r.miss_km).toFixed(3).padEnd(9),
    Number(r.rel_velocity_kms).toFixed(1).padEnd(8),
    Number(r.risk_score).toFixed(3).padEnd(6),
    Number(r.confidence).toFixed(2).padEnd(6),
    `${r.pname} vs ${r.sname}`,
  );
}

const counts = db.prepare("SELECT risk_level, COUNT(*) n FROM conjunctions GROUP BY risk_level").all();
console.log("\nlevels:", JSON.stringify(counts));
const objCount = db.prepare("SELECT COUNT(*) n FROM objects").get() as { n: number };
console.log("objects:", objCount.n);
