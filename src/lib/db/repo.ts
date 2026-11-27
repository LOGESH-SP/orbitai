import { ensureSeeded, getDb, queryAll, queryOne } from "./client";
import type { ConjunctionEvent, ManeuverOption, RiskFactor, RiskLevel, TrackedObject } from "@/lib/orbit/types";

interface ObjectRow {
  id: string;
  name: string;
  kind: string;
  operator: string;
  country: string;
  norad_id: string;
  epoch: string;
  inclination: number;
  raan: number;
  eccentricity: number;
  arg_perigee: number;
  mean_anomaly: number;
  mean_motion: number;
  semi_major_km: number;
  perigee_km: number;
  apogee_km: number;
  period_min: number;
  parent_id: string | null;
  covariance_m: number;
  tracking_age_days: number;
  rcs_m2: number;
  albedo: number;
  size_m: number;
  size_sigma_m: number;
  mass_kg: number;
  density_kg_m3: number;
  material: string;
  material_confidence: number;
  material_mix: string;
  ballistic_coefficient: number;
  area_to_mass: number;
}

interface ConjunctionRow {
  id: string;
  primary_id: string;
  secondary_id: string;
  tca: string;
  tca_ms: number;
  miss_km: number;
  miss_sigma_km: number;
  rel_velocity_kms: number;
  pc: number;
  pc_low: number;
  pc_high: number;
  hard_body_km: number;
  risk_score: number;
  risk_level: string;
  confidence: number;
  kinetic_energy_j: number;
  explanation: string;
  factors: string;
  status: string;
  maneuver_id: string | null;
}

function toTracked(row: ObjectRow): TrackedObject {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind as TrackedObject["kind"],
    operator: row.operator,
    country: row.country,
    noradId: row.norad_id,
    elements: {
      epoch: row.epoch,
      inclination: row.inclination,
      raan: row.raan,
      eccentricity: row.eccentricity,
      argPerigee: row.arg_perigee,
      meanAnomaly: row.mean_anomaly,
      meanMotion: row.mean_motion,
    },
    semiMajorKm: row.semi_major_km,
    perigeeKm: row.perigee_km,
    apogeeKm: row.apogee_km,
    periodMin: row.period_min,
    parentId: row.parent_id,
    covarianceM: row.covariance_m,
    trackingAgeDays: row.tracking_age_days,
    physical: {
      rcsM2: row.rcs_m2,
      albedo: row.albedo,
      sizeM: row.size_m,
      sizeSigmaM: row.size_sigma_m,
      massKg: row.mass_kg,
      densityKgM3: row.density_kg_m3,
      material: row.material,
      materialConfidence: row.material_confidence,
      materialMix: JSON.parse(row.material_mix) as { material: string; probability: number }[],
      ballisticCoefficient: row.ballistic_coefficient,
      areaToMassRatio: row.area_to_mass,
    },
  };
}

function toConjunction(row: ConjunctionRow): ConjunctionEvent {
  return {
    id: row.id,
    primaryId: row.primary_id,
    secondaryId: row.secondary_id,
    tca: row.tca,
    tcaMs: row.tca_ms,
    missKm: row.miss_km,
    missSigmaKm: row.miss_sigma_km,
    relVelocityKms: row.rel_velocity_kms,
    pc: row.pc,
    pcLow: row.pc_low,
    pcHigh: row.pc_high,
    hardBodyKm: row.hard_body_km,
    riskScore: row.risk_score,
    riskLevel: row.risk_level as RiskLevel,
    confidence: row.confidence,
    kineticEnergyJ: row.kinetic_energy_j,
    explanation: row.explanation,
    factors: JSON.parse(row.factors) as RiskFactor[],
    status: row.status as ConjunctionEvent["status"],
    maneuverId: row.maneuver_id,
  };
}

export function listObjects(): TrackedObject[] {
  ensureSeeded();
  return queryAll<ObjectRow>("SELECT * FROM objects ORDER BY name").map(toTracked);
}

export function getObject(id: string): TrackedObject | null {
  ensureSeeded();
  const row = queryOne<ObjectRow>("SELECT * FROM objects WHERE id = ?", [id]);
  return row ? toTracked(row) : null;
}

export function objectMap(): Map<string, TrackedObject> {
  return new Map(listObjects().map((o) => [o.id, o]));
}

export function listConjunctions(filter: { level?: string; status?: string; limit?: number } = {}) {
  ensureSeeded();
  const clauses: string[] = [];
  const params: (string | number)[] = [];
  if (filter.level && filter.level !== "all") {
    clauses.push("risk_level = ?");
    params.push(filter.level);
  }
  if (filter.status && filter.status !== "all") {
    clauses.push("status = ?");
    params.push(filter.status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const limit = filter.limit ?? 100;
  const rows = queryAll<ConjunctionRow>(
    `SELECT * FROM conjunctions ${where} ORDER BY risk_score DESC, tca_ms ASC LIMIT ${limit}`,
    params,
  );
  return rows.map(toConjunction);
}

export function getConjunction(id: string): ConjunctionEvent | null {
  ensureSeeded();
  const row = queryOne<ConjunctionRow>("SELECT * FROM conjunctions WHERE id = ?", [id]);
  return row ? toConjunction(row) : null;
}

export function conjunctionsForObject(objectId: string): ConjunctionEvent[] {
  ensureSeeded();
  return queryAll<ConjunctionRow>(
    "SELECT * FROM conjunctions WHERE primary_id = ? OR secondary_id = ? ORDER BY tca_ms",
    [objectId, objectId],
  ).map(toConjunction);
}

export function listManeuvers(conjunctionId: string): ManeuverOption[] {
  ensureSeeded();
  const rows = queryAll<{
    id: string;
    conjunction_id: string;
    label: string;
    direction: string;
    sign: number;
    delta_v_mps: number;
    lead_min: number;
    post_miss_km: number;
    post_pc: number;
    post_rel_v: number;
    fuel_kg: number;
    score: number;
    recommended: number;
    rationale: string;
    feasible: number;
  }>("SELECT * FROM maneuvers WHERE conjunction_id = ? ORDER BY recommended DESC, score DESC", [conjunctionId]);
  return rows.map((r) => ({
    id: r.id,
    conjunctionId: r.conjunction_id,
    label: r.label,
    direction: r.direction as ManeuverOption["direction"],
    sign: (r.sign >= 0 ? 1 : -1) as 1 | -1,
    deltaVMps: r.delta_v_mps,
    burnLeadMinutes: r.lead_min,
    postMissKm: r.post_miss_km,
    postPc: r.post_pc,
    postRelVelocityKms: r.post_rel_v,
    fuelKg: r.fuel_kg,
    score: r.score,
    recommended: r.recommended === 1,
    rationale: r.rationale,
    feasible: r.feasible === 1,
  }));
}

export function saveManeuvers(conjunctionId: string, options: ManeuverOption[]): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM maneuvers WHERE conjunction_id = ?").run(conjunctionId);
    const stmt = db.prepare(
      `INSERT INTO maneuvers (id, conjunction_id, label, direction, sign, delta_v_mps, lead_min, post_miss_km,
        post_pc, post_rel_v, fuel_kg, score, recommended, rationale, feasible, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    );
    for (const o of options) {
      stmt.run(
        o.id, conjunctionId, o.label, o.direction, o.sign, o.deltaVMps, Math.round(o.burnLeadMinutes),
        o.postMissKm, o.postPc, o.postRelVelocityKms, o.fuelKg, o.score, o.recommended ? 1 : 0,
        o.rationale, o.feasible ? 1 : 0, now,
      );
    }
    const recommended = options.find((o) => o.recommended);
    if (recommended) {
      db.prepare("UPDATE conjunctions SET maneuver_id = ?, status = 'mitigated' WHERE id = ?").run(
        recommended.id,
        conjunctionId,
      );
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
}

export function listSyncRuns() {
  ensureSeeded();
  return queryAll<{
    id: string;
    source: string;
    status: string;
    records: number;
    duration_ms: number;
    message: string;
    started_at: string;
    finished_at: string;
  }>("SELECT * FROM sync_runs ORDER BY finished_at DESC LIMIT 20");
}

export function listAlerts() {
  ensureSeeded();
  return queryAll<{
    id: string;
    conjunction_id: string;
    level: string;
    title: string;
    message: string;
    acknowledged: number;
    created_at: string;
  }>("SELECT * FROM alerts ORDER BY created_at DESC LIMIT 20");
}

export function listObservations(objectId?: string) {
  ensureSeeded();
  const sql = objectId
    ? "SELECT * FROM observations WHERE object_id = ? ORDER BY observed_at DESC LIMIT 30"
    : "SELECT * FROM observations ORDER BY observed_at DESC LIMIT 30";
  return queryAll<{
    id: string;
    object_id: string;
    source: string;
    observer: string;
    observed_at: string;
    sigma_km: number;
    innovation_km: number;
    gain: number;
    sigma_before: number;
    sigma_after: number;
  }>(sql, objectId ? [objectId] : []);
}

export function catalogStats() {
  ensureSeeded();
  const objects = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM objects")!;
  const satellites = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM objects WHERE kind = 'satellite'")!;
  const debris = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM objects WHERE kind != 'satellite'")!;
  const critical = queryOne<{ n: number }>(
    "SELECT COUNT(*) AS n FROM conjunctions WHERE risk_level IN ('critical','high')",
  )!;
  const total = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM conjunctions")!;
  const avgPc = queryOne<{ v: number }>("SELECT AVG(pc) AS v FROM conjunctions")!;
  const mitigated = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM maneuvers WHERE recommended = 1")!;
  const observations = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM observations")!;
  return {
    objects: objects.n,
    satellites: satellites.n,
    debris: debris.n,
    alerts: critical.n,
    conjunctions: total.n,
    avgPc: avgPc.v ?? 0,
    maneuversPlanned: mitigated.n,
    observations: observations.n,
  };
}

/** Worst risk level each object is involved in, for globe colouring. */
export function riskByObject(): Record<string, RiskLevel> {
  ensureSeeded();
  const rows = queryAll<{ primary_id: string; secondary_id: string; risk_level: string }>(
    "SELECT primary_id, secondary_id, risk_level FROM conjunctions",
  );
  const rank: Record<string, number> = { low: 0, medium: 1, high: 2, critical: 3 };
  const out: Record<string, RiskLevel> = {};
  for (const row of rows) {
    for (const id of [row.primary_id, row.secondary_id]) {
      const level = row.risk_level as RiskLevel;
      if (!out[id] || rank[level] > rank[out[id]]) out[id] = level;
    }
  }
  return out;
}

export function riskTimeline(): { bucket: string; hour: number; high: number; medium: number; low: number }[] {
  ensureSeeded();
  const rows = queryAll<{ tca_ms: number; risk_level: string }>(
    "SELECT tca_ms, risk_level FROM conjunctions ORDER BY tca_ms",
  );
  const now = Date.now();
  const buckets = new Map<number, { high: number; medium: number; low: number }>();
  for (let h = 0; h <= 96; h += 6) buckets.set(h, { high: 0, medium: 0, low: 0 });
  for (const row of rows) {
    const hours = (row.tca_ms - now) / 3_600_000;
    const bucket = Math.max(0, Math.min(96, Math.floor(hours / 6) * 6));
    const entry = buckets.get(bucket);
    if (!entry) continue;
    if (row.risk_level === "critical" || row.risk_level === "high") entry.high += 1;
    else if (row.risk_level === "medium") entry.medium += 1;
    else entry.low += 1;
  }
  return Array.from(buckets.entries()).map(([hour, v]) => ({ bucket: `+${hour}h`, hour, ...v }));
}
