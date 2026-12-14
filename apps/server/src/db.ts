import { Database, type SQLQueryBindings } from "bun:sqlite"
import { mkdirSync } from "node:fs"
import { randomUUID } from "node:crypto"
import type {
  AcceptanceCriterion,
  AgentConfig,
  AgentCapabilities,
  Artifact,
  ConfigCheckState,
  Experiment,
  ExperimentBudget,
  ExperimentVariant,
  ExperimentVariantInput,
  ExperimentType,
  Evaluation,
  Evidence,
  Observation,
  RawValue,
  Score,
  ScoringProfile,
  TaskAsset,
  TaskSetDef,
  TaskVersion,
  TraceEvent,
  Trial,
  TrialStatus,
} from "@octoagent-eval/protocol"
import { getBuiltinProfile } from "@octoagent-eval/scoring"

export interface EvalDBOptions {
  path: string
  /** Existing archives only: no directory creation, schema setup, or migration. */
  readonly?: boolean
}

const SCHEMA = /* sql */ `
CREATE TABLE IF NOT EXISTS task_sets (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS task_versions (
  id TEXT NOT NULL, version INTEGER NOT NULL, task_set_id TEXT NOT NULL,
  name TEXT NOT NULL, module TEXT NOT NULL, difficulty TEXT NOT NULL,
  critical INTEGER NOT NULL DEFAULT 0, prompt TEXT NOT NULL,
  execution_json TEXT NOT NULL, budget_json TEXT NOT NULL, expected_json TEXT NOT NULL,
  scoring_json TEXT NOT NULL, environment_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  PRIMARY KEY (id, version)
);
CREATE TABLE IF NOT EXISTS acceptance_criteria (
  id TEXT PRIMARY KEY, task_version_id TEXT NOT NULL, task_version INTEGER NOT NULL,
  key TEXT NOT NULL, name TEXT NOT NULL, evaluator_id TEXT NOT NULL,
  evaluator_version TEXT, weight REAL NOT NULL DEFAULT 1, is_required INTEGER NOT NULL DEFAULT 0,
  metric_id TEXT, params_json TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS task_assets (
  id TEXT PRIMARY KEY, task_version_id TEXT NOT NULL, task_version INTEGER NOT NULL,
  path TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_configs (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT '',
  adapter TEXT NOT NULL, model_provider_id TEXT, model_id TEXT,
  harness_json TEXT NOT NULL DEFAULT '{}', skill_json TEXT NOT NULL DEFAULT '{}',
  capabilities_json TEXT NOT NULL DEFAULT '{}', config_snapshot_json TEXT NOT NULL DEFAULT '{}',
  version INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'single',
  task_version_ids_json TEXT NOT NULL, task_set_snapshot_json TEXT NOT NULL DEFAULT '{}',
  repeat_count INTEGER NOT NULL DEFAULT 1, budget_json TEXT NOT NULL DEFAULT '{}',
  scoring_profile_id TEXT NOT NULL DEFAULT 'default-v1', pass_score REAL NOT NULL DEFAULT 70,
  evidence_coverage_required INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'created',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS experiment_variants (
  id TEXT PRIMARY KEY, experiment_id TEXT NOT NULL, label TEXT NOT NULL,
  agent_config_id TEXT NOT NULL, agent_config_snapshot_json TEXT NOT NULL DEFAULT '{}',
  variables_json TEXT NOT NULL DEFAULT '{}'
);
CREATE TABLE IF NOT EXISTS trials (
  id TEXT PRIMARY KEY, experiment_id TEXT NOT NULL, variant_id TEXT NOT NULL,
  task_version_id TEXT NOT NULL, task_version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'created', attempt INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER, finished_at INTEGER, evaluated_at INTEGER,
  infra_retry_count INTEGER NOT NULL DEFAULT 0, agent_error_json TEXT,
  expected_config_json TEXT, actual_config_json TEXT, config_check TEXT,
  workspace_dir TEXT, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS trace_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, trial_id TEXT NOT NULL,
  trace_id TEXT NOT NULL, seq INTEGER NOT NULL, ts INTEGER NOT NULL,
  type TEXT NOT NULL, span_json TEXT, data_json TEXT
);
CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY, trial_id TEXT NOT NULL, kind TEXT NOT NULL,
  path TEXT NOT NULL, sha256 TEXT NOT NULL, size INTEGER NOT NULL,
  phase TEXT NOT NULL, source TEXT NOT NULL, is_final INTEGER NOT NULL DEFAULT 0,
  mime TEXT NOT NULL DEFAULT 'application/octet-stream', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS evaluations (
  id TEXT PRIMARY KEY, trial_id TEXT NOT NULL, evaluator_id TEXT NOT NULL,
  evaluator_version TEXT NOT NULL, status TEXT NOT NULL, started_at INTEGER,
  finished_at INTEGER, error_json TEXT
);
CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY, evaluation_id TEXT NOT NULL, trial_id TEXT NOT NULL,
  metric_id TEXT NOT NULL, raw_value TEXT NOT NULL, unit TEXT,
  weight REAL, scale_json TEXT
);
CREATE TABLE IF NOT EXISTS evidence (
  id TEXT PRIMARY KEY, observation_id TEXT NOT NULL, evaluation_id TEXT NOT NULL,
  type TEXT NOT NULL, ref TEXT NOT NULL, content_json TEXT
);
CREATE TABLE IF NOT EXISTS scores (
  id TEXT PRIMARY KEY, trial_id TEXT NOT NULL, metric_id TEXT NOT NULL,
  rating REAL NOT NULL, weighted_score REAL NOT NULL, coverage_state TEXT NOT NULL,
  scorer_version TEXT NOT NULL, raw_value TEXT
);
CREATE TABLE IF NOT EXISTS scoring_profiles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, version INTEGER NOT NULL,
  weights_json TEXT NOT NULL, function_spec_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS experiment_profiles (
  experiment_id TEXT PRIMARY KEY, profile_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS trial_attempts (
  trial_id TEXT NOT NULL, attempt_no INTEGER NOT NULL, snapshot_json TEXT NOT NULL,
  PRIMARY KEY(trial_id, attempt_no)
);
CREATE TABLE IF NOT EXISTS task_set_versions (
  id TEXT PRIMARY KEY, task_set_id TEXT NOT NULL, version INTEGER NOT NULL, snapshot_json TEXT NOT NULL,
  UNIQUE(task_set_id,version)
);
CREATE TABLE IF NOT EXISTS baselines (
  id TEXT PRIMARY KEY, experiment_id TEXT NOT NULL, variant_id TEXT NOT NULL,
  name TEXT NOT NULL, created_at INTEGER NOT NULL, snapshot_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS regressions (
  id TEXT PRIMARY KEY, baseline_run TEXT NOT NULL, candidate_run TEXT NOT NULL,
  task_id TEXT NOT NULL, task_version INTEGER NOT NULL, status TEXT NOT NULL,
  reason TEXT NOT NULL, issue_ref TEXT NOT NULL, updated_at INTEGER NOT NULL,
  UNIQUE(baseline_run, candidate_run)
);
CREATE TABLE IF NOT EXISTS evaluation_runs (
  id TEXT PRIMARY KEY, trial_id TEXT NOT NULL, created_at INTEGER NOT NULL,
  report_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_trial ON evaluation_runs(trial_id, created_at);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY, type TEXT NOT NULL,
  payload_json TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 3,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL,
  run_at INTEGER NOT NULL, error_json TEXT
);
CREATE INDEX IF NOT EXISTS idx_trials_experiment ON trials(experiment_id);
CREATE INDEX IF NOT EXISTS idx_trace_trial ON trace_events(trial_id, seq);
CREATE INDEX IF NOT EXISTS idx_artifacts_trial ON artifacts(trial_id);
CREATE INDEX IF NOT EXISTS idx_scores_trial ON scores(trial_id);
CREATE INDEX IF NOT EXISTS idx_jobs_pending ON jobs(type, status, run_at);
`

export class EvalDB {
  readonly db: Database

  constructor(opts: EvalDBOptions) {
    if (opts.readonly) {
      if (opts.path === ":memory:") throw new Error("Read-only audit requires a persisted database")
      this.db = new Database(opts.path, {readonly: true})
      this.db.exec("PRAGMA busy_timeout = 5000;")
      this.db.exec("PRAGMA foreign_keys = ON;")
      return
    }
    if (opts.path !== ":memory:") mkdirSync(opts.path.slice(0, Math.max(0, opts.path.lastIndexOf("/"))), { recursive: true })
    this.db = new Database(opts.path)
    this.db.exec("PRAGMA journal_mode = WAL;")
    this.db.exec("PRAGMA busy_timeout = 5000;")
    this.db.exec("PRAGMA foreign_keys = ON;")
    this.db.exec(SCHEMA)
    this.tx(() => {
      const columns = this.db.query("PRAGMA table_info(trials)").all() as { name: string }[]
      if (!columns.some(column => column.name === "repeat_index")) {
        this.db.exec("ALTER TABLE trials ADD COLUMN repeat_index INTEGER")
      }
      const experimentColumns = this.db.query("PRAGMA table_info(experiments)").all() as {name: string}[]
      const taskColumns = this.db.query("PRAGMA table_info(task_versions)").all() as {name:string}[]
      if (!taskColumns.some(column => column.name === "coverage_json")) this.db.exec("ALTER TABLE task_versions ADD COLUMN coverage_json TEXT")
      if (!experimentColumns.some(column => column.name === "mode")) this.db.exec("ALTER TABLE experiments ADD COLUMN mode TEXT NOT NULL DEFAULT 'debug'")
      this.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_trial_repeat ON trials(experiment_id, variant_id, task_version_id, task_version, repeat_index)")
    })
  }

  close(): void {
    this.db.close()
  }

  tx<T>(fn: () => T): T {
    return this.db.transaction(fn).immediate()
  }

  now(): number {
    return Date.now()
  }

  /* ---------------- 序列化 ---------------- */

  private serialize(value: unknown): string {
    return JSON.stringify(value ?? null)
  }

  private deserialize<T>(text: string | null | undefined, fallback: T): T {
    if (text === null || text === undefined || text === "") return fallback
    try {
      return JSON.parse(text) as T
    } catch {
      return fallback
    }
  }

  /* ---------------- TaskSets ---------------- */

  upsertTaskSet(def: TaskSetDef): void {
    this.db
      .query(
        `INSERT INTO task_sets (id, name, category, description, version, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET name=excluded.name, category=excluded.category, description=excluded.description`,
      )
      .run(def.id, def.name, def.category, def.description, def.version ?? 1, this.now())
  }

  listTaskSets(): Array<TaskSetDef & { taskCount: number }> {
    const rows = this.db
      .query(
        `SELECT ts.*, (SELECT COUNT(DISTINCT tv.id) FROM task_versions tv WHERE tv.task_set_id = ts.id) AS taskCount
         FROM task_sets ts ORDER BY ts.created_at ASC`,
      )
      .all() as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      category: String(r.category),
      description: String(r.description),
      version: Number(r.version),
      taskCount: Number(r.taskCount),
    }))
  }

  /* ---------------- TaskVersions ---------------- */

  taskVersionExists(id: string, version: number): boolean {
    const row = this.db.query("SELECT 1 FROM task_versions WHERE id = ? AND version = ?").get(id, version)
    return row !== null
  }

  insertTaskVersion(task: TaskVersion, assets: TaskAsset[], criteria: AcceptanceCriterion[], taskSetId: string): void {
    this.tx(() => {
      this.db
        .query(
          `INSERT INTO task_versions (id, version, task_set_id, name, module, difficulty, critical, prompt,
             execution_json, budget_json, expected_json, scoring_json, environment_json, created_at, coverage_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          task.id,
          task.version,
          taskSetId,
          task.name,
          task.module,
          task.difficulty,
          task.critical ? 1 : 0,
          task.prompt,
          this.serialize(task.execution),
          this.serialize(task.budget),
          this.serialize(task.expected),
          this.serialize(task.scoring),
          "{}",
          this.now(),
          task.coverage ? this.serialize(task.coverage) : null,
        )
      for (const c of criteria) {
        this.db
          .query(
            `INSERT INTO acceptance_criteria (id, task_version_id, task_version, key, name, evaluator_id,
               evaluator_version, weight, is_required, metric_id, params_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(
            randomUUID(),
            task.id,
            task.version,
            c.key,
            c.name,
            c.evaluatorId,
            c.evaluatorVersion ?? null,
            c.weight,
            c.isRequired ? 1 : 0,
            c.metricId ?? null,
            this.serialize(c.params),
          )
      }
      for (const a of assets) {
        this.db
          .query(
            `INSERT INTO task_assets (id, task_version_id, task_version, path, sha256, size)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(randomUUID(), task.id, task.version, a.path, a.sha256, a.size)
      }
    })
  }

  getTaskVersion(id: string, version: number): TaskVersion | null {
    const row = this.db
      .query("SELECT * FROM task_versions WHERE id = ? AND version = ?")
      .get(id, version) as Record<string, unknown> | null
    if (!row) return null
    return this.mapTaskVersion(row)
  }

  getTaskVersions(id: string): TaskVersion[] {
    const rows = this.db
      .query("SELECT * FROM task_versions WHERE id = ? ORDER BY version DESC")
      .all(id) as Array<Record<string, unknown>>
    return rows.map((r) => this.mapTaskVersion(r))
  }

  listTaskVersions(): TaskVersion[] {
    const rows = this.db.query("SELECT * FROM task_versions ORDER BY id ASC, version DESC").all() as Array<Record<string, unknown>>
    const map = new Map<string, TaskVersion>()
    for (const r of rows) {
      const tv = this.mapTaskVersion(r)
      if (!map.has(tv.id)) map.set(tv.id, tv)
    }
    return [...map.values()]
  }

  private mapTaskVersion(row: Record<string, unknown>): TaskVersion {
    const id = String(row.id)
    const version = Number(row.version)
    const criteria = this.getCriteria(id, version)
    const assets = this.getAssets(id, version)
    return {
      id,
      version,
      name: String(row.name),
      module: row.module as TaskVersion["module"],
      difficulty: row.difficulty as TaskVersion["difficulty"],
      critical: Boolean(row.critical),
      ...(row.coverage_json ? {coverage:this.deserialize<TaskVersion['coverage']>(String(row.coverage_json),undefined)} : {}),
      prompt: String(row.prompt),
      execution: this.deserialize(String(row.execution_json), { mode: "api", repeat: 1, timeoutSeconds: 900, maxInfraRetries: 1, interaction: "scripted" }),
      budget: this.deserialize(String(row.budget_json), { tokens: 0, targetDurationSeconds: 600 }),
      expected: this.deserialize(String(row.expected_json), { requiredOutputs: [] }),
      scoring: this.deserialize(String(row.scoring_json), { profile: "default-v1", passScore: 70, evidenceCoverageRequired: true }),
      evaluators: criteria,
      attachments: assets,
      taskSetId: String(row.task_set_id),
      createdAt: Number(row.created_at),
    }
  }

  private getCriteria(taskId: string, version: number): AcceptanceCriterion[] {
    const rows = this.db
      .query("SELECT * FROM acceptance_criteria WHERE task_version_id = ? AND task_version = ? ORDER BY rowid ASC")
      .all(taskId, version) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      key: String(r.key),
      name: String(r.name),
      evaluatorId: String(r.evaluator_id),
      evaluatorVersion: r.evaluator_version ? String(r.evaluator_version) : undefined,
      weight: Number(r.weight),
      isRequired: Boolean(r.is_required),
      metricId: r.metric_id ? String(r.metric_id) : undefined,
      params: this.deserialize<Record<string, unknown>>(String(r.params_json), {}),
    }))
  }

  private getAssets(taskId: string, version: number): TaskAsset[] {
    const rows = this.db
      .query("SELECT * FROM task_assets WHERE task_version_id = ? AND task_version = ?")
      .all(taskId, version) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      path: String(r.path),
      sha256: String(r.sha256),
      size: Number(r.size),
    }))
  }

  getTaskAssets(taskId: string, version: number): TaskAsset[] {
    return this.getAssets(taskId, version)
  }

  /* ---------------- AgentConfigs ---------------- */

  insertAgentConfig(cfg: AgentConfig): void {
    this.db
      .query(
        `INSERT INTO agent_configs (id, name, kind, adapter, model_provider_id, model_id,
           harness_json, skill_json, capabilities_json, config_snapshot_json, version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        cfg.id,
        cfg.name,
        cfg.kind,
        cfg.adapter,
        cfg.modelProviderId ?? null,
        cfg.modelId ?? null,
        this.serialize(cfg.harness),
        this.serialize(cfg.skill),
        this.serialize(cfg.capabilities),
        this.serialize(cfg.configSnapshot),
        cfg.version,
        cfg.createdAt,
      )
  }

  listAgentConfigs(): AgentConfig[] {
    const rows = this.db.query("SELECT * FROM agent_configs ORDER BY created_at ASC").all() as Array<Record<string, unknown>>
    return rows.map((r) => this.mapAgentConfig(r))
  }

  getAgentConfig(id: string): AgentConfig | null {
    const row = this.db.query("SELECT * FROM agent_configs WHERE id = ?").get(id) as Record<string, unknown> | null
    return row ? this.mapAgentConfig(row) : null
  }

  deleteAgentConfig(id: string): boolean {
    const res = this.db.query("DELETE FROM agent_configs WHERE id = ?").run(id)
    return res.changes > 0
  }

  updateAgentConfig(id: string, patch: Partial<AgentConfig>): AgentConfig | null {
    const existing = this.getAgentConfig(id)
    if (!existing) return null
    const updated: AgentConfig = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      version: (existing.version ?? 1) + 1,
    }
    updated.configSnapshot = structuredClone(updated) as unknown as Record<string, unknown>
    this.db
      .query(
        `UPDATE agent_configs SET name=?, kind=?, adapter=?, model_provider_id=?, model_id=?,
           harness_json=?, skill_json=?, capabilities_json=?, config_snapshot_json=?, version=?
         WHERE id=?`,
      )
      .run(
        updated.name,
        updated.kind,
        updated.adapter,
        updated.modelProviderId ?? null,
        updated.modelId ?? null,
        this.serialize(updated.harness),
        this.serialize(updated.skill),
        this.serialize(updated.capabilities),
        this.serialize(updated.configSnapshot),
        updated.version,
        id,
      )
    return this.getAgentConfig(id)
  }

  countAgentReferences(id: string): number {
    const row = this.db
      .query("SELECT COUNT(*) AS n FROM experiment_variants WHERE agent_config_id = ?")
      .get(id) as { n?: unknown } | null
    return Number(row?.n ?? 0)
  }

  private mapAgentConfig(row: Record<string, unknown>): AgentConfig {
    return {
      id: String(row.id),
      name: String(row.name),
      kind: String(row.kind),
      adapter: row.adapter as AgentConfig["adapter"],
      modelProviderId: row.model_provider_id ? String(row.model_provider_id) : undefined,
      modelId: row.model_id ? String(row.model_id) : undefined,
      harness: this.deserialize<Record<string, unknown>>(String(row.harness_json), {}),
      skill: this.deserialize<Record<string, unknown>>(String(row.skill_json), {}),
      capabilities: this.deserialize<AgentCapabilities>(String(row.capabilities_json), defaultCapabilities("unknown")),
      configSnapshot: this.deserialize<Record<string, unknown>>(String(row.config_snapshot_json), {}),
      version: Number(row.version),
      createdAt: Number(row.created_at),
    }
  }

  /* ---------------- Experiments ---------------- */

  insertExperiment(
    input: {
      id: string
      name: string
      type: ExperimentType
      taskVersionIds: string[]
      taskVersions?: Record<string, number>
      mode?: "debug" | "formal"
      profileSnapshot?: ScoringProfile
      repeatCount: number
      budget: ExperimentBudget
      scoringProfileId: string
      passScore: number
      evidenceCoverageRequired: boolean
      variants: ExperimentVariant[]
    },
  ): void {
    this.tx(() => {
      this.db
        .query(
          `INSERT INTO experiments (id, name, type, task_version_ids_json, task_set_snapshot_json,
             repeat_count, budget_json, scoring_profile_id, pass_score, evidence_coverage_required, status, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          input.id,
          input.name,
          input.type,
          this.serialize(input.taskVersionIds),
          this.serialize(input.taskVersions ?? Object.fromEntries(input.taskVersionIds.map(id => [id, this.getTaskVersions(id)[0]!.version]))),
          input.repeatCount,
          this.serialize(input.budget),
          input.scoringProfileId,
          input.passScore,
          input.evidenceCoverageRequired ? 1 : 0,
          "created",
          this.now(),
        )
      this.db.query("INSERT INTO experiment_profiles VALUES (?, ?)").run(input.id, this.serialize(input.profileSnapshot ?? this.resolveProfile(input.scoringProfileId)))
      this.db.query("UPDATE experiments SET mode=? WHERE id=?").run(input.mode ?? "debug", input.id)
      for (const v of input.variants) {
        this.db
          .query(
            `INSERT INTO experiment_variants (id, experiment_id, label, agent_config_id,
               agent_config_snapshot_json, variables_json)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(v.id, input.id, v.label, v.agentConfigId, this.serialize(v.agentConfigSnapshot), this.serialize(v.variables))
      }
    })
  }

  getExperiment(id: string): Experiment | null {
    const row = this.db.query("SELECT * FROM experiments WHERE id = ?").get(id) as Record<string, unknown> | null
    if (!row) return null
    return this.mapExperiment(row)
  }

  listExperiments(): Experiment[] {
    const rows = this.db.query("SELECT * FROM experiments ORDER BY created_at DESC").all() as Array<Record<string, unknown>>
    return rows.map((r) => this.mapExperiment(r))
  }

  private mapExperiment(row: Record<string, unknown>): Experiment {
    const id = String(row.id)
    const variants = this.db
      .query("SELECT * FROM experiment_variants WHERE experiment_id = ? ORDER BY rowid ASC")
      .all(id) as Array<Record<string, unknown>>
    return {
      id,
      name: String(row.name),
      type: row.type as ExperimentType,
      mode: (row.mode ?? "debug") as "debug" | "formal",
      taskVersions: this.deserialize<Record<string, number>>(String(row.task_set_snapshot_json), {}),
      taskVersionIds: this.deserialize<string[]>(String(row.task_version_ids_json), []),
      repeatCount: Number(row.repeat_count),
      budget: this.deserialize<ExperimentBudget>(String(row.budget_json), {}),
      scoringProfileId: String(row.scoring_profile_id),
      passScore: Number(row.pass_score),
      evidenceCoverageRequired: Boolean(row.evidence_coverage_required),
      status: row.status as Experiment["status"],
      createdAt: Number(row.created_at),
      variants: variants.map((v) => ({
        id: String(v.id),
        label: String(v.label),
        agentConfigId: String(v.agent_config_id),
        agentConfigSnapshot: this.deserialize<Record<string, unknown>>(String(v.agent_config_snapshot_json), {}),
        variables: this.deserialize<Record<string, unknown>>(String(v.variables_json), {}),
      })),
    }
  }

  setExperimentStatus(id: string, status: Experiment["status"]): void {
    this.db.query("UPDATE experiments SET status = ? WHERE id = ?").run(status, id)
  }

  /* ---------------- Trials ---------------- */

  insertTrial(
    trial: {
      id: string
      experimentId: string
      variantId: string
      taskVersionId: string
      taskVersion: number
      repeatIndex?: number
      expectedConfig: Record<string, unknown>
    },
  ): void {
    this.db
      .query(
        `INSERT INTO trials (id, experiment_id, variant_id, task_version_id, task_version,
           status, attempt, infra_retry_count, repeat_index, expected_config_json, created_at)
         VALUES (?, ?, ?, ?, ?, 'created', 0, 0, ?, ?, ?)`,
      )
      .run(
        trial.id,
        trial.experimentId,
        trial.variantId,
        trial.taskVersionId,
        trial.taskVersion,
        trial.repeatIndex ?? null,
        this.serialize(trial.expectedConfig),
        this.now(),
      )
  }

  getTrial(id: string): Trial | null {
    const row = this.db.query("SELECT * FROM trials WHERE id = ?").get(id) as Record<string, unknown> | null
    return row ? this.mapTrial(row) : null
  }

  listTrials(filter: { experimentId?: string; status?: TrialStatus; variantId?: string; limit?: number; offset?: number }): Trial[] {
    const conds: string[] = []
    const args: SQLQueryBindings[] = []
    if (filter.experimentId) {
      conds.push("experiment_id = ?")
      args.push(filter.experimentId)
    }
    if (filter.status) {
      conds.push("status = ?")
      args.push(filter.status)
    }
    if (filter.variantId) {
      conds.push("variant_id = ?")
      args.push(filter.variantId)
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : ""
    args.push(filter.limit ?? 200, filter.offset ?? 0)
    const rows = this.db
      .query(`SELECT * FROM trials ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...args) as Array<Record<string, unknown>>
    return rows.map((r) => this.mapTrial(r))
  }

  updateTrial(id: string, patch: {
    status?: TrialStatus
    startedAt?: number | null
    finishedAt?: number | null
    attempt?: number
    infraRetryCount?: number
    agentError?: Trial["agentError"] | null
    actualConfig?: Record<string, unknown> | null
    configCheck?: ConfigCheckState | null
    workspaceDir?: string
  }): void {
    const sets: string[] = []
    const args: SQLQueryBindings[] = []
    if (patch.status !== undefined) {
      sets.push("status = ?")
      args.push(patch.status)
    }
    if (patch.startedAt !== undefined) {
      sets.push("started_at = ?")
      args.push(patch.startedAt)
    }
    if (patch.finishedAt !== undefined) {
      sets.push("finished_at = ?")
      args.push(patch.finishedAt)
    }
    if (patch.attempt !== undefined) {
      sets.push("attempt = ?")
      args.push(patch.attempt)
    }
    if (patch.infraRetryCount !== undefined) {
      sets.push("infra_retry_count = ?")
      args.push(patch.infraRetryCount)
    }
    if (patch.agentError !== undefined) {
      sets.push("agent_error_json = ?")
      args.push(this.serialize(patch.agentError))
    }
    if (patch.actualConfig !== undefined) {
      sets.push("actual_config_json = ?")
      args.push(this.serialize(patch.actualConfig))
    }
    if (patch.configCheck !== undefined) {
      sets.push("config_check = ?")
      args.push(patch.configCheck)
    }
    if (patch.workspaceDir !== undefined) {
      sets.push("workspace_dir = ?")
      args.push(patch.workspaceDir)
    }
    if (sets.length === 0) return
    args.push(id)
    this.db.query(`UPDATE trials SET ${sets.join(", ")} WHERE id = ?`).run(...args)
  }

  markEvaluated(id: string, at: number): void {
    this.db.query("UPDATE trials SET evaluated_at = ? WHERE id = ?").run(at, id)
  }

  private mapTrial(row: Record<string, unknown>): Trial {
    const variantId = String(row.variant_id)
    const variantLabel = this.db
      .query("SELECT label FROM experiment_variants WHERE id = ?")
      .get(variantId) as { label?: unknown } | null
    return {
      id: String(row.id),
      experimentId: String(row.experiment_id),
      variantId,
      variantLabel: variantLabel?.label ? String(variantLabel.label) : undefined,
      taskVersionId: String(row.task_version_id),
      taskVersion: Number(row.task_version),
      status: row.status as TrialStatus,
      repeatIndex: row.repeat_index == null ? undefined : Number(row.repeat_index),
      attempt: Number(row.attempt),
      startedAt: row.started_at !== null && row.started_at !== undefined ? Number(row.started_at) : undefined,
      finishedAt: row.finished_at !== null && row.finished_at !== undefined ? Number(row.finished_at) : undefined,
      evaluatedAt: row.evaluated_at !== null && row.evaluated_at !== undefined ? Number(row.evaluated_at) : undefined,
      infraRetryCount: Number(row.infra_retry_count),
      agentError: this.deserialize(String(row.agent_error_json), undefined),
      expectedConfig: this.deserialize<Record<string, unknown>>(String(row.expected_config_json), {}),
      actualConfig: this.deserialize<Record<string, unknown> | null>(String(row.actual_config_json), null) ?? undefined,
      configCheck: row.config_check ? (row.config_check as ConfigCheckState) : undefined,
      workspaceDir: row.workspace_dir ? String(row.workspace_dir) : undefined,
      createdAt: Number(row.created_at),
    }
  }

  getTrialVariantLabel(trialId: string): string | undefined {
    const t = this.getTrial(trialId)
    return t?.variantLabel
  }

  /* ---------------- Trace / Artifacts ---------------- */

  insertTraceEvents(events: TraceEvent[]): void {
    if (events.length === 0) return
    const stmt = this.db.prepare(
      `INSERT INTO trace_events (trial_id, trace_id, seq, ts, type, span_json, data_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    this.tx(() => {
      for (const e of events) {
        stmt.run(e.trialId, e.traceId, e.seq, e.ts, e.type, this.serialize(e.span), this.serialize(e.data))
      }
    })
  }

  getTraceEvents(trialId: string): TraceEvent[] {
    const rows = this.db
      .query("SELECT * FROM trace_events WHERE trial_id = ? ORDER BY seq ASC")
      .all(trialId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: Number(r.id),
      trialId: String(r.trial_id),
      traceId: String(r.trace_id),
      seq: Number(r.seq),
      ts: Number(r.ts),
      type: r.type as TraceEvent["type"],
      span: this.deserialize(String(r.span_json), undefined),
      data: this.deserialize<Record<string, unknown> | undefined>(String(r.data_json), undefined),
    }))
  }

  insertArtifacts(artifacts: Artifact[]): void {
    if (artifacts.length === 0) return
    const stmt = this.db.prepare(
      `INSERT INTO artifacts (id, trial_id, kind, path, sha256, size, phase, source, is_final, mime, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    this.tx(() => {
      for (const a of artifacts) {
        stmt.run(a.id, a.trialId, a.kind, a.path, a.sha256, a.size, a.phase, a.source, a.isFinal ? 1 : 0, a.mime, this.now())
      }
    })
  }

  getArtifacts(trialId: string): Artifact[] {
    const rows = this.db
      .query("SELECT * FROM artifacts WHERE trial_id = ? ORDER BY path ASC")
      .all(trialId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      trialId: String(r.trial_id),
      kind: r.kind as Artifact["kind"],
      path: String(r.path),
      sha256: String(r.sha256),
      size: Number(r.size),
      phase: String(r.phase),
      source: r.source as Artifact["source"],
      isFinal: Boolean(r.is_final),
      mime: String(r.mime),
    }))
  }

  getArtifact(id: string): Artifact | null {
    const row = this.db.query("SELECT * FROM artifacts WHERE id = ?").get(id) as Record<string, unknown> | null
    if (!row) return null
    return {
      id: String(row.id),
      trialId: String(row.trial_id),
      kind: row.kind as Artifact["kind"],
      path: String(row.path),
      sha256: String(row.sha256),
      size: Number(row.size),
      phase: String(row.phase),
      source: row.source as Artifact["source"],
      isFinal: Boolean(row.is_final),
      mime: String(row.mime),
    }
  }

  clearTrialRuntimeData(trialId: string): void {
    this.tx(() => {
      this.db.query("DELETE FROM trace_events WHERE trial_id = ?").run(trialId)
      this.db.query("DELETE FROM artifacts WHERE trial_id = ?").run(trialId)
    })
  }

  /* ---------------- Evaluations ---------------- */

  saveEvaluation(record: { evaluation: Evaluation; observations: Observation[]; evidence: Evidence[] }): void {
    this.tx(() => {
      this.db
        .query(
          `INSERT INTO evaluations (id, trial_id, evaluator_id, evaluator_version, status, started_at, finished_at, error_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          record.evaluation.id,
          record.evaluation.trialId,
          record.evaluation.evaluatorId,
          record.evaluation.evaluatorVersion,
          record.evaluation.status,
          record.evaluation.startedAt ?? null,
          record.evaluation.finishedAt ?? null,
          record.evaluation.error ? this.serialize({ message: record.evaluation.error }) : null,
        )
      const obs = record.observations.map((o) => ({
        ...o,
        id: o.id ?? randomUUID(),
        trialId: o.trialId ?? record.evaluation.trialId,
      }))
      for (const o of obs) {
        this.db
          .query(
            `INSERT INTO observations (id, evaluation_id, trial_id, metric_id, raw_value, unit, weight, scale_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .run(o.id, o.evaluationId, o.trialId, o.metricId, this.serialize(o.rawValue), o.unit ?? null, o.weight ?? null, o.scale ? this.serialize(o.scale) : null)
      }
      record.evidence.forEach((e, i) => {
        this.db
          .query(
            `INSERT INTO evidence (id, observation_id, evaluation_id, type, ref, content_json)
             VALUES (?, ?, ?, ?, ?, ?)`,
          )
          .run(e.id ?? randomUUID(), e.observationId ?? obs[Math.min(i, obs.length - 1)]?.id ?? randomUUID(), e.evaluationId, e.type, e.ref, e.content !== undefined ? this.serialize(e.content) : null)
      })
    })
  }

  listEvaluations(filter: { trialId?: string; status?: string; limit?: number; offset?: number }): Evaluation[] {
    const conds: string[] = []
    const args: SQLQueryBindings[] = []
    if (filter.trialId) {
      conds.push("trial_id = ?")
      args.push(filter.trialId)
    }
    if (filter.status) {
      conds.push("status = ?")
      args.push(filter.status)
    }
    const where = conds.length ? `WHERE ${conds.join(" AND ")}` : ""
    args.push(filter.limit ?? 200, filter.offset ?? 0)
    const rows = this.db
      .query(`SELECT * FROM evaluations ${where} ORDER BY started_at DESC LIMIT ? OFFSET ?`)
      .all(...args) as Array<Record<string, unknown>>
    return rows.map((r) => this.mapEvaluation(r))
  }

  getEvaluation(id: string): Evaluation | null {
    const row = this.db.query("SELECT * FROM evaluations WHERE id = ?").get(id) as Record<string, unknown> | null
    return row ? this.mapEvaluation(row) : null
  }

  private mapEvaluation(row: Record<string, unknown>): Evaluation {
    const err = this.deserialize<{ message?: string } | null>(String(row.error_json), null)
    return {
      id: String(row.id),
      trialId: String(row.trial_id),
      evaluatorId: String(row.evaluator_id),
      evaluatorVersion: String(row.evaluator_version),
      status: row.status as Evaluation["status"],
      startedAt: row.started_at ? Number(row.started_at) : undefined,
      finishedAt: row.finished_at ? Number(row.finished_at) : undefined,
      error: err?.message,
    }
  }

  getObservationsForTrial(trialId: string): Observation[] {
    const rows = this.db
      .query("SELECT * FROM observations WHERE trial_id = ? ORDER BY rowid ASC")
      .all(trialId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      evaluationId: String(r.evaluation_id),
      trialId: String(r.trial_id),
      metricId: String(r.metric_id),
      rawValue: this.deserialize<RawValue>(String(r.raw_value), 0),
      unit: r.unit ? String(r.unit) : undefined,
      weight: r.weight !== null && r.weight !== undefined ? Number(r.weight) : undefined,
      scale: this.deserialize(String(r.scale_json), undefined),
    }))
  }

  getEvidenceForTrial(trialId: string): Evidence[] {
    const rows = this.db
      .query(
        `SELECT ev.* FROM evidence ev
         JOIN evaluations e ON e.id = ev.evaluation_id
         WHERE e.trial_id = ? ORDER BY ev.rowid ASC`,
      )
      .all(trialId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      observationId: String(r.observation_id),
      evaluationId: String(r.evaluation_id),
      type: r.type as Evidence["type"],
      ref: String(r.ref),
      content: this.deserialize(String(r.content_json), undefined),
    }))
  }

  getEvidenceForEvaluation(evaluationId: string): Evidence[] {
    const rows = this.db
      .query("SELECT * FROM evidence WHERE evaluation_id = ? ORDER BY rowid ASC")
      .all(evaluationId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      observationId: String(r.observation_id),
      evaluationId: String(r.evaluation_id),
      type: r.type as Evidence["type"],
      ref: String(r.ref),
      content: this.deserialize(String(r.content_json), undefined),
    }))
  }

  getObservationsForEvaluation(evaluationId: string): Observation[] {
    const rows = this.db
      .query("SELECT * FROM observations WHERE evaluation_id = ? ORDER BY rowid ASC")
      .all(evaluationId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      evaluationId: String(r.evaluation_id),
      trialId: String(r.trial_id),
      metricId: String(r.metric_id),
      rawValue: this.deserialize<RawValue>(String(r.raw_value), 0),
      unit: r.unit ? String(r.unit) : undefined,
      weight: r.weight !== null && r.weight !== undefined ? Number(r.weight) : undefined,
      scale: this.deserialize(String(r.scale_json), undefined),
    }))
  }

  clearTrialEvaluationData(trialId: string): void {
    this.tx(() => {
      const evalIds = (this.db.query("SELECT id FROM evaluations WHERE trial_id = ?").all(trialId) as Array<{ id: string }>).map((r) => r.id)
      for (const eid of evalIds) {
        this.db.query("DELETE FROM observations WHERE evaluation_id = ?").run(eid)
        this.db.query("DELETE FROM evidence WHERE evaluation_id = ?").run(eid)
      }
      this.db.query("DELETE FROM evaluations WHERE trial_id = ?").run(trialId)
      this.db.query("DELETE FROM scores WHERE trial_id = ?").run(trialId)
    })
  }

  /* ---------------- Scores ---------------- */

  saveScores(trialId: string, scores: Score[]): void {
    this.tx(() => {
      this.db.query("DELETE FROM scores WHERE trial_id = ?").run(trialId)
      const stmt = this.db.prepare(
        `INSERT INTO scores (id, trial_id, metric_id, rating, weighted_score, coverage_state, scorer_version, raw_value)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      for (const s of scores) {
        stmt.run(randomUUID(), trialId, s.metricId, s.rating, s.weightedScore, s.coverageState, s.scorerVersion, s.rawValue !== undefined ? this.serialize(s.rawValue) : null)
      }
    })
  }

  getScoresForTrial(trialId: string): Score[] {
    const rows = this.db
      .query("SELECT * FROM scores WHERE trial_id = ? ORDER BY rowid ASC")
      .all(trialId) as Array<Record<string, unknown>>
    return rows.map((r) => ({
      trialId: String(r.trial_id),
      metricId: String(r.metric_id),
      rating: Number(r.rating),
      weightedScore: Number(r.weighted_score),
      coverageState: r.coverage_state as Score["coverageState"],
      scorerVersion: String(r.scorer_version),
      rawValue: this.deserialize<RawValue | undefined>(String(r.raw_value), undefined),
    }))
  }

  /* ---------------- ScoringProfiles ---------------- */

  upsertScoringProfile(profile: ScoringProfile): void {
    const existing = this.db.query("SELECT id FROM scoring_profiles WHERE id = ?").get(profile.id)
    if (existing) return
    this.db
      .query(
        `INSERT INTO scoring_profiles (id, name, version, weights_json, function_spec_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(profile.id, profile.name, profile.version, this.serialize(profile.weights), this.serialize(profile.functionSpec ?? {}), this.now())
  }

  getScoringProfile(id: string): ScoringProfile | null {
    const row = this.db.query("SELECT * FROM scoring_profiles WHERE id = ?").get(id) as Record<string, unknown> | null
    if (!row) return null
    return {
      id: String(row.id),
      name: String(row.name),
      version: Number(row.version),
      weights: this.deserialize<Record<string, number>>(String(row.weights_json), {}),
      functionSpec: this.deserialize<Record<string, unknown>>(String(row.function_spec_json), {}),
      createdAt: Number(row.created_at),
    }
  }

  experimentProfile(exp: Experiment): ScoringProfile {
    const row = this.db.query("SELECT profile_json FROM experiment_profiles WHERE experiment_id = ?").get(exp.id) as {profile_json: string} | null
    return row ? JSON.parse(row.profile_json) as ScoringProfile : this.resolveProfile(exp.scoringProfileId)
  }

  resolveProfile(id: string): ScoringProfile {
    return this.getScoringProfile(id) ?? getBuiltinProfile(id) ?? getBuiltinProfile("default-v1")!
  }

  listScoringProfiles(): ScoringProfile[] {
    const rows = this.db.query("SELECT * FROM scoring_profiles ORDER BY created_at ASC").all() as Array<Record<string, unknown>>
    return rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      version: Number(r.version),
      weights: this.deserialize<Record<string, number>>(String(r.weights_json), {}),
      functionSpec: this.deserialize<Record<string, unknown>>(String(r.function_spec_json), {}),
      createdAt: Number(r.created_at),
    }))
  }
}

function defaultCapabilities(agent: string): AgentCapabilities {
  return {
    agent,
    module: "external",
    multiTurn: true,
    fileInput: true,
    imageInput: false,
    streamingEvents: true,
    contextMetrics: true,
    configInjection: true,
    faultInjection: false,
    crossSession: false,
  }
}
