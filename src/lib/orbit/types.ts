import type { Vec3 } from "./vec";

export type ObjectKind = "satellite" | "debris" | "rocket_body" | "unknown";
export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface OrbitalElements {
  /** Epoch of the elements, ISO-8601 UTC. */
  epoch: string;
  inclination: number; // deg
  raan: number; // deg, right ascension of ascending node
  eccentricity: number; // dimensionless
  argPerigee: number; // deg
  meanAnomaly: number; // deg
  meanMotion: number; // rev / day
}

export interface StateVector {
  r: Vec3; // km
  v: Vec3; // km/s
}

/** Physical characterization derived from sensor measurements. */
export interface PhysicalProfile {
  rcsM2: number;
  albedo: number;
  sizeM: number;
  sizeSigmaM: number;
  massKg: number;
  densityKgM3: number;
  material: string;
  materialConfidence: number;
  materialMix: { material: string; probability: number }[];
  ballisticCoefficient: number;
  areaToMassRatio: number;
}

export interface TrackedObject {
  id: string;
  name: string;
  kind: ObjectKind;
  operator: string;
  country: string;
  noradId: string;
  elements: OrbitalElements;
  semiMajorKm: number;
  perigeeKm: number;
  apogeeKm: number;
  periodMin: number;
  parentId: string | null;
  /** 1-sigma position uncertainty, metres. */
  covarianceM: number;
  /** Days since the last orbit determination update. */
  trackingAgeDays: number;
  physical: PhysicalProfile;
}

export interface ConjunctionEvent {
  id: string;
  primaryId: string;
  secondaryId: string;
  tca: string;
  tcaMs: number;
  missKm: number;
  missSigmaKm: number;
  relVelocityKms: number;
  pc: number;
  pcLow: number;
  pcHigh: number;
  hardBodyKm: number;
  riskScore: number;
  riskLevel: RiskLevel;
  confidence: number;
  kineticEnergyJ: number;
  explanation: string;
  factors: RiskFactor[];
  status: "open" | "mitigated" | "watch" | "closed";
  maneuverId: string | null;
}

export interface RiskFactor {
  key: string;
  label: string;
  value: string;
  /** Normalised 0..1 severity of this factor. */
  severity: number;
  /** Relative contribution to the final risk score, 0..1. */
  contribution: number;
  detail: string;
}

export interface ManeuverOption {
  id: string;
  conjunctionId: string;
  label: string;
  direction: "along-track" | "radial" | "cross-track";
  sign: 1 | -1;
  deltaVMps: number;
  burnLeadMinutes: number;
  postMissKm: number;
  postPc: number;
  postRelVelocityKms: number;
  fuelKg: number;
  score: number;
  recommended: boolean;
  rationale: string;
  feasible: boolean;
}
