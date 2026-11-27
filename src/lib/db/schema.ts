/** SQLite schema — standard SQL, portable to Cloudflare D1 (same dialect). */

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS objects (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  kind                TEXT NOT NULL,
  operator            TEXT NOT NULL DEFAULT '',
  country             TEXT NOT NULL DEFAULT '',
  norad_id            TEXT NOT NULL DEFAULT '',
  epoch               TEXT NOT NULL,
  inclination         REAL NOT NULL,
  raan                REAL NOT NULL,
  eccentricity        REAL NOT NULL,
  arg_perigee         REAL NOT NULL,
  mean_anomaly        REAL NOT NULL,
  mean_motion         REAL NOT NULL,
  semi_major_km       REAL NOT NULL,
  perigee_km          REAL NOT NULL,
  apogee_km           REAL NOT NULL,
  period_min          REAL NOT NULL,
  parent_id           TEXT,
  covariance_m        REAL NOT NULL,
  tracking_age_days   REAL NOT NULL DEFAULT 0,
  rcs_m2              REAL NOT NULL,
  albedo              REAL NOT NULL,
  size_m              REAL NOT NULL,
  size_sigma_m        REAL NOT NULL,
  mass_kg             REAL NOT NULL,
  density_kg_m3       REAL NOT NULL,
  material            TEXT NOT NULL,
  material_confidence REAL NOT NULL,
  material_mix        TEXT NOT NULL,
  ballistic_coefficient REAL NOT NULL,
  area_to_mass        REAL NOT NULL,
  created_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_objects_kind ON objects(kind);
CREATE INDEX IF NOT EXISTS idx_objects_alt ON objects(perigee_km, apogee_km);

CREATE TABLE IF NOT EXISTS conjunctions (
  id                TEXT PRIMARY KEY,
  primary_id        TEXT NOT NULL REFERENCES objects(id),
  secondary_id      TEXT NOT NULL REFERENCES objects(id),
  tca               TEXT NOT NULL,
  tca_ms            INTEGER NOT NULL,
  miss_km           REAL NOT NULL,
  miss_sigma_km     REAL NOT NULL,
  rel_velocity_kms  REAL NOT NULL,
  pc                REAL NOT NULL,
  pc_low            REAL NOT NULL,
  pc_high           REAL NOT NULL,
  hard_body_km      REAL NOT NULL,
  risk_score        REAL NOT NULL,
  risk_level        TEXT NOT NULL,
  confidence        REAL NOT NULL,
  kinetic_energy_j  REAL NOT NULL,
  explanation       TEXT NOT NULL,
  factors           TEXT NOT NULL,
  status            TEXT NOT NULL DEFAULT 'open',
  maneuver_id       TEXT,
  pc_samples        INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_conj_tca ON conjunctions(tca_ms);
CREATE INDEX IF NOT EXISTS idx_conj_risk ON conjunctions(risk_score DESC);

CREATE TABLE IF NOT EXISTS maneuvers (
  id              TEXT PRIMARY KEY,
  conjunction_id  TEXT NOT NULL REFERENCES conjunctions(id),
  label           TEXT NOT NULL,
  direction       TEXT NOT NULL,
  sign            INTEGER NOT NULL,
  delta_v_mps     REAL NOT NULL,
  lead_min        REAL NOT NULL,
  post_miss_km    REAL NOT NULL,
  post_pc         REAL NOT NULL,
  post_rel_v      REAL NOT NULL,
  fuel_kg         REAL NOT NULL,
  score           REAL NOT NULL,
  recommended     INTEGER NOT NULL DEFAULT 0,
  rationale       TEXT NOT NULL,
  feasible        INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mv_conj ON maneuvers(conjunction_id);

CREATE TABLE IF NOT EXISTS observations (
  id            TEXT PRIMARY KEY,
  object_id     TEXT NOT NULL REFERENCES objects(id),
  source        TEXT NOT NULL,
  observer      TEXT NOT NULL,
  observed_at   TEXT NOT NULL,
  pos_x         REAL NOT NULL,
  pos_y         REAL NOT NULL,
  pos_z         REAL NOT NULL,
  sigma_km      REAL NOT NULL,
  innovation_km REAL NOT NULL,
  gain          REAL NOT NULL,
  sigma_before  REAL NOT NULL,
  sigma_after   REAL NOT NULL,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_obs_object ON observations(object_id, observed_at DESC);

CREATE TABLE IF NOT EXISTS sync_runs (
  id          TEXT PRIMARY KEY,
  source      TEXT NOT NULL,
  status      TEXT NOT NULL,
  records     INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  message     TEXT NOT NULL DEFAULT '',
  started_at  TEXT NOT NULL,
  finished_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  id              TEXT PRIMARY KEY,
  conjunction_id  TEXT NOT NULL,
  level           TEXT NOT NULL,
  title           TEXT NOT NULL,
  message         TEXT NOT NULL,
  acknowledged    INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL
);
`;
