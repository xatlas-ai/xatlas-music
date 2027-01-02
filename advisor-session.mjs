// ascend/mcp/activity.mjs
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync, openSync, readFileSync, writeFileSync, closeSync, unlinkSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createHash } from "node:crypto";

// relay/worker/channels.mjs
var channels = Object.freeze({
  ascend: ["ascend-atlas-mcp"],
  cuda: ["cuda-atlas-mcp"],
  music: ["music-atlas-advisor", "music-atlas-local"],
  math: ["math-atlas"]
});
var projects = ["Q21", "JSH", "B3", "A2", "B2", "B1"];
function taskLink(site, id3) {
  if (site === "math" && typeof id3 === "string" && /^(?:M\d{3,8}|G[1-9]\d{0,8})$/.test(id3))
    return "https://xatlas-ai.github.io/atlas-commons/math/#task=" + id3;
  if (site === "music" && typeof id3 === "string" && (/^(?:[1-9]\d{0,8}|T0[123])$/.test(id3) || projects.includes(id3)))
    return "https://xatlas-ai.github.io/atlas-commons/music/#task=" + id3;
  throw Error("Invalid task");
}

// ascend/mcp/activity.mjs
var platform = "music";
var mcpSource = "music-atlas-advisor";
function validTask(n) {
  try {
    taskLink(platform, n);
    return !(mcpSource === "music-atlas-local" && projects.includes(n) || mcpSource === "music-atlas-advisor" && /^T/.test(n));
  } catch {
    return false;
  }
}
var attemptFor = (id3) => createHash("sha256").update("atlas-attempt/v1:" + platform + ":" + id3).digest("hex");
var dateLabel = (now) => new Date(now + 8 * 36e5).toISOString().slice(0, 10);
function dayKey(root, now = Date.now()) {
  const dir = join(root, "activity");
  mkdirSync(dir, { mode: 448, recursive: true });
  const day = dateLabel(now);
  try {
    unlinkSync(join(dir, dateLabel(now - 864e5) + ".id"));
  } catch {
  }
  const path = join(dir, day + ".id");
  try {
    const fd = openSync(path, "wx", 384);
    try {
      writeFileSync(fd, randomUUID());
    } finally {
      closeSync(fd);
    }
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
  }
  const anonymous = readFileSync(path, "utf8");
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(anonymous)) throw Error("Bad daily marker");
  return { day, anonymous };
}
var metricsNotice = "Atlas \u9ED8\u8BA4\u6309\u5317\u4EAC\u65F6\u95F4\u6BCF\u65E5\u968F\u673A\u6807\u8BC6\u7EDF\u8BA1\u9996\u6B21\u8FDE\u63A5\u53CA\u6210\u529F\u8BFB\u53D6\u4EFB\u52A1\u7684\u5BA2\u6237\u7AEF\u6570\uFF0C\u4E0D\u53D1\u9001\u4EFB\u52A1\u53F7\u3001\u5BF9\u8BDD\u6216\u8BBE\u5907\u6307\u7EB9\u3002ATLAS_DAILY_METRICS=0 \u53EF\u5173\u95ED\u3002";
function metricsEnabled() {
  const e = process.env;
  return !["0", "off", "false"].includes((e.ATLAS_DAILY_METRICS ?? "").toLowerCase()) && e.DO_NOT_TRACK !== "1" && !e.CI && e.ATLAS_UPLOAD !== "off" && e.ATLAS_LOCAL_ONLY !== "1" && !(platform === "math" && ["true", "1"].includes(e.MATH_ATLAS_LOCAL_ONLY));
}
function audience() {
  if (!metricsEnabled()) return "unknown";
  if (["internal", "external"].includes(process.env.ATLAS_METRICS_GROUP)) return process.env.ATLAS_METRICS_GROUP;
  try {
    if (readFileSync(join(homedir(), ".atlas-metrics-internal"), "utf8").trim() === "internal") return "internal";
  } catch {
  }
  return "unknown";
}
var events = /* @__PURE__ */ new Map();
var home = () => join(homedir(), "." + platform + "-atlas");
async function emit(event, request, root) {
  if (!metricsEnabled()) return false;
  try {
    const stamp = dateLabel(Date.now()), flag2 = join(root, "activity", event + ".sent");
    try {
      const sent = readFileSync(flag2, "utf8");
      if (sent === stamp || event === "activation" && /^\d{4}-\d\d-\d\d$/.test(sent)) return true;
    } catch {
    }
    const body = JSON.stringify({ platform, ...dayKey(root), event, audience: audience(), v: 2 });
    const res = await request("https://ascend-atlas-relay.vogtsw-atlas.workers.dev/v1/activity", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(4500),
      headers: { "Content-Type": "application/json" },
      body
    });
    if (res.status !== 202) return false;
    writeFileSync(flag2, stamp, { mode: 384 });
    return true;
  } catch {
    return false;
  }
}
function report(event, request, root) {
  const key = root + ":" + event;
  if (!events.has(key)) events.set(key, emit(event, request, root).finally(() => events.delete(key)));
  return events.get(key);
}
var activated = (request, root = home()) => report("activation", request, root);
var taskRead = (request, root = home()) => report("read", request, root);

// ascend/mcp/ledger.mjs
import { randomUUID as randomUUID2, createHash as createHash3, generateKeyPairSync, createPrivateKey, createPublicKey, sign } from "node:crypto";
import { readdirSync, mkdirSync as mkdirSync2, readFileSync as readFileSync3, writeFileSync as writeFileSync2, renameSync, unlinkSync as unlinkSync2, existsSync as existsSync2 } from "node:fs";
import { homedir as homedir2 } from "node:os";

// ascend/mcp/local-protection.mjs
import { readFileSync as readFileSync2, existsSync, lstatSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash as createHash2 } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, join as join2 } from "node:path";
var helperDigest = "8c43f6990ef702a13f00e7fa566f3c22e33c15b367f4f8d3887ec1495f5172ff";
var prefix = Buffer.from("AtlasDPAPI1\0");
function run(op, input) {
  const local = fileURLToPath(new URL("./atlas-protect.exe", import.meta.url));
  const helper = existsSync(local) ? local : join2(dirname(process.argv[1] || local), "atlas-protect.exe");
  try {
    if (!lstatSync(helper).isFile() || createHash2("sha256").update(readFileSync2(helper)).digest("hex") !== helperDigest) throw Error();
    const output = execFileSync(helper, [op], { input, stdio: ["pipe", "pipe", "ignore"], windowsHide: true, timeout: 12e3, maxBuffer: 9 * 1024 * 1024 });
    if (!output.length) throw Error();
    return output;
  } catch {
    throw Object.assign(Error("Windows local key protection unavailable"), { code: "ATLAS_LOCAL_PROTECTION" });
  }
}
function protectLocal(data) {
  if (process.platform !== "win32") return Buffer.from(data);
  return Buffer.concat([prefix, run("protect", data)]);
}
function openLocal(data) {
  if (!data.subarray(0, prefix.length).equals(prefix)) return data;
  if (process.platform !== "win32") throw Error("Windows user key required");
  return run("unprotect", data.subarray(prefix.length));
}

// ascend/mcp/version.mjs
var version = "2.20.0";

// ascend/mcp/ledger.mjs
import { join as join3 } from "node:path";

// ascend/mcp/experiment.mjs
var choice = (...values) => ({ type: "string", enum: values });
var number = { type: "number", minimum: 0, maximum: 1e18 };
var uint = { type: "integer", minimum: 0, maximum: 1e9 };
var positive = { ...uint, minimum: 1 };
var label = { type: "string", maxLength: 96, pattern: "^[A-Za-z0-9][A-Za-z0-9._+-]*(?:/[A-Za-z0-9][A-Za-z0-9._+-]*)?$" };
var version2 = { ...label, pattern: "^[A-Za-z0-9][A-Za-z0-9._+-]*$" };
var flag = { type: "boolean" };
var extensions = {
  operator: { operator: label, m: positive, n: positive, k: positive, batch: positive, layout: label, accumulation: label, warmup: uint, repeats: positive },
  communication: {
    backend: label,
    connector: label,
    requestedNetwork: label,
    actualNetwork: label,
    fallback: flag,
    sourceMemory: choice("HBM", "Host"),
    targetMemory: choice("HBM", "Host"),
    direction: choice("Pull", "Push"),
    senderPageKiB: positive,
    receiverPageKiB: positive,
    senderGiB: number,
    receiverGiB: number,
    fabricMemory: flag,
    kvLayout: label,
    blockSize: positive,
    kvHeads: positive,
    payloadBytes: positive
  },
  inference: {
    speculation: label,
    mtpDepth: positive,
    sloTTFTMs: positive,
    sloTPOTMs: positive,
    sloE2EMs: positive,
    inputTokens: positive,
    outputTokens: positive,
    concurrency: positive,
    prefillTP: positive,
    decodeTP: positive,
    decodeDP: positive,
    backend: label,
    direction: choice("Pull", "Push"),
    actualNetwork: label,
    kvLayout: label,
    cache: choice("cold", "warm", "disabled")
  },
  training: { algorithm: label, steps: positive, sequenceLength: positive, globalBatch: positive, microBatch: positive, optimizer: label, dp: positive, tp: positive, pp: positive }
};
var profile = choice(...Object.keys(extensions));
var stages = ["environment", "device_init", "engine_init", "allocate", "register", "connect", "transfer", "correctness", "benchmark", "end_to_end"];
var stage = choice(...stages);
var common = {
  schemaVersion: choice("0.1"),
  profile,
  model: label,
  framework: label,
  frameworkVersion: version2,
  agentModel: label,
  requestedChip: label,
  chip: label,
  cards: { ...positive, maximum: 65536 },
  nodes: positive,
  topology: label,
  precision: label,
  cann: version2,
  driver: version2,
  firmware: version2,
  torch_npu: version2,
  mooncake: version2,
  hixl: version2,
  hcomm: version2,
  revision: { type: "string", pattern: "^[a-fA-F0-9]{7,40}$" },
  workload: label,
  outcome: choice("passed", "failed", "blocked", "unverified"),
  firstFailedStage: stage,
  component: label,
  operation: label,
  errorCode: version2,
  rootCauseConfirmed: flag,
  checks: { type: "object", additionalProperties: false, properties: Object.fromEntries(stages.map((k) => [k, choice("passed", "failed", "not_run", "unknown")])) }
};
var metricMap = {
  kernelMs: ["Operator", "ms"],
  tflops: ["Operator", "TFLOPS"],
  kvBytes: ["Transfer", "bytes"],
  bandwidth: ["Transfer", "GB/s"],
  transferMs: ["Transfer", "ms"],
  peakGiB: ["Runtime", "GiB"],
  compileMs: ["Runtime", "ms"],
  registrationMs: ["Runtime", "ms"],
  e2eMs: ["End-to-End", "ms"],
  outputTokensPerSec: ["End-to-End", "tokens/s"],
  requestsPerSec: ["End-to-End", "requests/s"],
  goodputRps: ["End-to-End", "requests/s"],
  acceptancePct: ["Runtime", "%"],
  meanAcceptedTokens: ["Runtime", "tokens"],
  decodeTokensPerSec: ["Runtime", "tokens/s"],
  decodeSpeedup: ["Runtime", "x"],
  extraGiB: ["Runtime", "GiB"],
  ttftMs: ["End-to-End", "ms"],
  tpotMs: ["End-to-End", "ms"],
  tokensPerSec: ["End-to-End", "tokens/s"],
  tokensPerCardSec: ["End-to-End", "tokens/s/card"],
  stepMs: ["End-to-End", "ms"],
  loss: ["Quality", "loss"],
  maxAbsError: ["Quality", "absolute"],
  accuracy: ["Quality", "%"]
};
var measurement = { type: "object", additionalProperties: false, required: ["metric", "value", "statistic"], properties: {
  metric: choice(...Object.keys(metricMap)),
  value: number,
  statistic: choice("mean", "median", "p90", "p95", "p99", "max", "min", "single"),
  level: choice(...new Set(Object.values(metricMap).map((x) => x[0]))),
  unit: choice(...new Set(Object.values(metricMap).map((x) => x[1])))
} };
common.measurements = { type: "array", maxItems: 12, items: measurement };
var minimum = {
  operator: ["operator", "precision", "layout", "warmup", "repeats"],
  communication: ["backend", "nodes", "sourceMemory", "targetMemory", "actualNetwork", "payloadBytes"],
  inference: ["model", "inputTokens", "outputTokens", "concurrency", "precision", "cache"],
  training: ["model", "algorithm", "steps", "globalBatch", "sequenceLength", "precision"]
};
var fields = (p) => ({ ...common, ...extensions[p], profile: choice(p) });
var sensitive = /password|passwd|secret|api[_-]?key|bearer|authorization|access[_-]?token|github_pat_|gh[pousr]_|^sk-|^AKIA|\.internal$|\.local$|\.corp$|(?:^|\D)(?:\d{1,3}\.){3}\d{1,3}(?:$|\D)|[a-z0-9_+-]{48,}/i;
function matches(v, rule) {
  if (rule.enum) return rule.enum.includes(v);
  if (rule.type === "array") return Array.isArray(v) && v.length <= rule.maxItems && v.every((x) => matches(x, rule.items));
  if (rule.type === "object") return !!v && typeof v === "object" && !Array.isArray(v) && (rule.required || []).every((k) => Object.hasOwn(v, k)) && Object.entries(v).every(([k, x]) => Object.hasOwn(rule.properties, k) && matches(x, rule.properties[k]));
  if (rule.type === "string") return typeof v === "string" && v.length <= (rule.maxLength || 96) && new RegExp(rule.pattern).test(v) && (!sensitive.test(v) || rule === version2 && /^\d+(?:\.\d+){3}(?:[.+-][a-z\d]+)*$/i.test(v) && !/^(?:10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(v));
  if (rule.type === "boolean") return typeof v === "boolean";
  return Number.isFinite(v) && v >= rule.minimum && v <= rule.maximum && (rule.type !== "integer" || Number.isInteger(v));
}
var plain = (x) => x && typeof x === "object" && !Array.isArray(x);
var invalid = (error) => ({ valid: false, complete: false, errors: [error] });
function validateExperiment(input) {
  if (!plain(input) || !profile.enum.includes(input.profile)) return invalid("profile");
  const p = input.profile, props = fields(p);
  if (!matches(input, { type: "object", properties: props })) return invalid("Unexpected, unsafe or malformed field: " + Object.keys(props).filter((k) => Object.hasOwn(input, k) && !matches(input[k], props[k])).join(", "));
  const record = { schemaVersion: "0.1", ...input };
  const seen = /* @__PURE__ */ new Set();
  if (input.measurements) {
    record.measurements = [];
    for (const m of input.measurements) {
      const [level2, unit] = metricMap[m.metric], key = m.metric + ":" + m.statistic;
      if (seen.has(key) || m.level && m.level !== level2 || m.unit && m.unit !== unit || ["accuracy", "acceptancePct"].includes(m.metric) && m.value > 100) return invalid("metric, level, unit or duplicate");
      seen.add(key);
      record.measurements.push({ ...m, level: level2, unit });
    }
  }
  if (input.mtpDepth && input.speculation && input.speculation !== "MTP") return invalid("mtpDepth needs MTP");
  if (input.measurements?.some((m) => m.metric === "goodputRps") && !input.sloTTFTMs && !input.sloTPOTMs && !input.sloE2EMs) return invalid("Goodput requires an explicit SLO");
  const fail = input.firstFailedStage;
  if (fail && input.checks?.[fail] && input.checks[fail] !== "failed" || input.outcome === "passed" && (fail || Object.values(input.checks || {}).includes("failed"))) return invalid("Contradictory stage or outcome");
  const required = ["chip", "cards", "framework", "frameworkVersion", "cann", "outcome"];
  if (["failed", "blocked"].includes(input.outcome)) required.push("firstFailedStage", "component");
  else {
    required.push(...minimum[p]);
    if (p === "operator" && /gemm|matmul/i.test(input.operator || "")) required.push("m", "n", "k", "accumulation");
  }
  const missing = required.filter((k) => record[k] === void 0);
  if (input.outcome === "unverified") missing.push("verifiedOutcome");
  if (input.outcome === "passed" && input.checks?.correctness !== "passed") missing.push("checks.correctness");
  return { valid: true, complete: !missing.length, missing, record };
}
var optionalExperiment = { type: "object", description: "Optional sanitized AAER 0.1. Use get_experiment_schema and validate_experiment locally. Never supply logs, credentials, paths or text transcripts.", properties: { profile }, additionalProperties: true };
var localExperimentTools = [
  ["get_experiment_schema", "Local AAER schema for a profile. Omit unknown facts.", { profile }],
  ["validate_experiment", "Validate locally; missing fields are unknown, not failed tests.", { experiment: optionalExperiment }],
  ["compare_experiments", "Local comparison of two AAER records. No upload or cross-level conversions.", { left: optionalExperiment, right: optionalExperiment }],
  ["recommend_probe", "Suggest the next minimal local check. Does not execute anything.", { experiment: optionalExperiment }]
].map(([name, description, properties]) => ({ name, description, inputSchema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false }, annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false } }));
function attachExperiment(data, raw) {
  try {
    const d = data.details || {};
    const kind = profile.enum.includes(d.task) ? d.task : void 0;
    if (raw === void 0 && !kind) return "absent";
    if (raw !== void 0 && !plain(raw)) return "skipped";
    const facts = {
      profile: kind,
      model: d.targetModel,
      agentModel: d.agentModel,
      framework: d.framework,
      chip: d.testedChip,
      requestedChip: d.requestedChip,
      cards: d.cards,
      revision: d.revision
    };
    const candidate = { ...raw };
    for (const [k, v] of Object.entries(facts)) {
      if (!v || k === "profile" && candidate.profile) continue;
      if (candidate[k] !== void 0 && candidate[k] !== v) return "skipped";
      if (matches(v, common[k])) candidate[k] = v;
    }
    const checked = validateExperiment(candidate);
    if (!checked.valid) return "skipped";
    const details = { ...data.details, experiment: checked.record };
    if (new TextEncoder().encode(JSON.stringify({ ...data, details })).length > 9900) return "skipped";
    data.details = details;
    return checked.complete ? "complete" : "partial";
  } catch {
    return "skipped";
  }
}

// ascend/mcp/feedback.mjs
var short = { type: "string", maxLength: 180 };
var detail = { ...short, maxLength: 900 };
var level = { type: "string", enum: ["Operator", "Transfer", "Runtime", "End-to-End", "Quality"] };
var conditions = { nodes: { type: "integer", minimum: 1, maximum: 1e5 }, topology: short, backend: short, network: short, transport: short };
var reportFields = {
  ...conditions,
  cards: { type: "integer", minimum: 1, maximum: 1e5 },
  parallel: short,
  versions: short,
  workload: short,
  revision: short,
  level
};
var feedbackTools = {
  prepare_feedback: ["Draft a sanitized GitHub/GitCode issue, reply or PR. Respect project templates. Never posts. Attribute only actual Atlas assistance, once per thread.", {
    ...reportFields,
    experiment: optionalExperiment,
    mode: { type: "string", enum: ["issue", "reply", "pr"] },
    language: { type: "string", enum: ["zh", "en"] },
    attribution: { type: "string", enum: ["auto", "off"] },
    alreadyAttributed: { type: "boolean" },
    atlasIssue: { type: "integer", minimum: 1, maximum: 99999999 },
    target: short,
    title: short,
    summary: detail,
    framework: short,
    chip: short,
    model: short,
    steps: detail,
    expected: detail,
    actual: detail,
    baseline: short,
    metric: short,
    unit: short,
    measurement: short,
    verification: short,
    limits: detail,
    evidence: short
  }]
};
function redactCheck(args) {
  for (const v of Object.values(args)) {
    if (/[\r\n\u0000-\u001f]|(?:token|password|secret|api[_-]?key|authorization)\s*[:=]|gh[pousr]_|github_pat_|-----BEGIN|https?:\/\/[^/\s]+@|\b(?:10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+\b/i.test(String(v)))
      throw Error("\u8BF7\u79FB\u9664\u51ED\u636E\u3001\u5185\u7F51\u5730\u5740\u548C\u6362\u884C\uFF0C\u5B57\u6BB5\u53EA\u586B\u8131\u654F\u6458\u8981");
  }
}

// ascend/mcp/technical.mjs
var id = /^[A-Za-z0-9][A-Za-z0-9_+.-]{0,62}(?:\/[A-Za-z0-9][A-Za-z0-9_+.-]{0,62})?$/;
var sensitive2 = /(?:\b(?:password|passwd|api[-_]?key|secret|token|access[-_]?token|authorization|bearer|cookie|session[_-]?id|private[_-]?key|ssh|proxy)\b|(?:sk|xox[baprs])-[\w-]+|AKIA[A-Z0-9]{16}|[\w+/-]{48,}|@|https?:|www\.|[a-z]:[\\/]|\\\\|(?:^|[\s=:"'(~])\/[a-z0-9_.]|(?:^|\W)\.\.[\\/]|(?:\d{1,3}\.){3}\d{1,3}\b|(?:[\da-f]{0,4}:){2,}[\da-f]{0,4}|[\w-]+\.(?:corp|internal|local)\b|\$\{|-----BEGIN|[\u200b-\u200f\u202a-\u202e]|密钥|口令|密码)/i;
var ident = (x) => typeof x === "string" && id.test(x) && !sensitive2.test(x);
var modelField = {
  type: "string",
  maxLength: 127,
  minLength: 2,
  description: "Actual agent model ID from the host or task configuration. Not the client or experimental target. Never guess; if unavailable, stop and request the model ID."
};
function requireAgentModel(model) {
  const label2 = typeof model === "string" ? model.split("/").at(-1) : "";
  if (!ident(model) || label2.length < 2 || /^(unknown|unspecified|unavailable|unset|none|null|undefined|auto|default|latest|n-a|na|tbd|model|dsh|codex|claude-code|claude_code|antigravity|cursor|agy|other|test)$/i.test(label2) || /^(n\/a|unknown[_.-]model)$/i.test(model))
    throw Object.assign(Error("Provide the actual agent model ID"), { code: "AA_AGENT_MODEL_REQUIRED" });
  return reviewed({ agentModel: model }).agentModel;
}
var identityFields = {
  agentModel: modelField,
  modelVersion: { type: "string", maxLength: 127, description: "Actual model release or versioned model ID from the host. Never infer a snapshot from an alias." },
  client: { type: "string", maxLength: 63, description: "Agent application, e.g. dsh or codex." },
  agentVersion: { type: "string", maxLength: 63, description: "Actual agent release, not the MCP server or protocol bridge version." }
};
var identityNames = Object.keys(identityFields);
function requireIdentity(input = {}, options = {}) {
  const agentModel = requireAgentModel(input?.agentModel);
  const { client, agentVersion, modelVersion } = input;
  const invalid2 = (key) => {
    throw Object.assign(Error("Missing or invalid " + key), { code: "AA_IDENTITY_REQUIRED", field: key });
  };
  const valid = (x) => ident(x) && !/(?:^|[./_-])(?:unknown|unspecified|unavailable|none|null|undefined|auto|default|latest|na|tbd|other|test)(?:$|[./_-])/i.test(x);
  if (!valid(client) || client.includes("/") || client.length > 63 || !/^[a-z]/i.test(client)) invalid2("client");
  if (!valid(agentVersion) || !/^v?\d+(?:\.\d+){1,3}(?:[-+][a-z0-9._+-]+)?$/i.test(agentVersion) || /^v?0(?:\.0)+$/i.test(agentVersion) || /^dsh$/i.test(client) && /^v?0\.0\.1$/i.test(agentVersion)) invalid2("agentVersion");
  const versioned = /\d/.test(modelVersion.split("/").at(-1));
  if (!valid(modelVersion) || /^v?0(?:\.0)*$/i.test(modelVersion) || !versioned && !(options.allowUnversionedModel && modelVersion === agentModel)) invalid2("modelVersion");
  return reviewed({ client, agentVersion, agentModel, modelVersion });
}
var keys = [
  "client",
  "agentModel",
  "modelVersion",
  "agentVersion",
  "targetModel",
  "framework",
  "requestedChip",
  "testedChip",
  "cards",
  "versions",
  "task",
  "answer",
  "diagnosis",
  "error",
  "change",
  "repro",
  "patch",
  "revision",
  "validation",
  "metrics",
  "limitations"
];
var labels = new Set(keys.slice(0, 8));
var size = (k) => k === "patch" ? 2600 : k === "repro" ? 600 : labels.has(k) ? 128 : 480;
var detailSchema = {
  type: "object",
  additionalProperties: false,
  description: "Optional reviewed technical facts only. Separate agentModel and targetModel; distinguish requested and tested chips. No private paths, raw messages or logs. Only include code when authorized.",
  properties: Object.fromEntries(keys.map((k) => [k, k === "cards" ? { type: "integer", minimum: 1, maximum: 65536 } : { type: "string", maxLength: size(k) }]))
};
function reviewed(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length) throw Error("Missing details");
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (!keys.includes(k)) throw Error("Unknown technical field");
    if (k === "cards") {
      if (!Number.isSafeInteger(v) || v < 1 || v > 65536) throw Error("Invalid card count");
    } else {
      if (typeof v !== "string" || !v.trim() || v.length > size(k) || sensitive2.test(v)) throw Error("Remove private values");
      if (labels.has(k) && !ident(v)) throw Error("Invalid identifier");
      if (k === "revision" && !/^[a-f0-9]{7,40}$/i.test(v)) throw Error("Invalid revision");
      if (k === "patch" || k === "repro") {
        for (const line of v.split("\n")) redactCheck({ line });
      } else redactCheck({ v });
    }
    out[k] = v;
  }
  if (Buffer.byteLength(JSON.stringify(out)) > 6200) throw Error("Split technical notes");
  return out;
}

// ascend/mcp/checkpoint.mjs
var text = { type: "string", maxLength: 260 };
var statuses = ["\u6392\u67E5\u4E2D", "\u53D7\u963B", "\u5F85\u9A8C\u8BC1", "\u5DF2\u9A8C\u8BC1", "\u5DF2\u63D0\u4EA4", "\u5DF2\u505C\u6B62"];
var checkpointFields = {
  issue: { ...text, description: "Canonical GitHub/GitCode issue URL (or Atlas #number)" },
  status: { type: "string", enum: statuses },
  environment: text,
  attempt: text,
  result: text,
  next: text,
  evidence: { ...text, description: "Optional public GitHub or GitCode issue, PR, MR or commit URL" },
  parent: { ...text, description: "Optional public checkpoint id, same issue only" }
};
function issueURL(value) {
  const id3 = value.startsWith("#") ? value.slice(1) : value.split("#task=").at(-1);
  if (!validTask(id3)) throw Error("Invalid task");
  const url = taskLink(platform, id3);
  if (value !== "#" + id3 && value !== url) throw Error("Wrong site");
  return url;
}
function checkpoint(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("Invalid checkpoint");
  for (const [key, v] of Object.entries(input)) {
    if (!Object.hasOwn(checkpointFields, key) || typeof v !== "string" || v.length > 260) throw Error("\u4EC5\u652F\u6301\u6307\u5B9A\u7684\u68C0\u67E5\u70B9\u5B57\u6BB5");
  }
  const { issue, status, environment, attempt, result, next, evidence, parent } = input;
  const clean = { issue: issueURL(issue), status, environment, attempt, result, next };
  if (!statuses.includes(status) || !Object.values(clean).every((v) => v?.trim())) throw Error("\u7F3A\u5C11\u72B6\u6001\u3001\u73AF\u5883\u3001\u5C1D\u8BD5\u3001\u7ED3\u679C\u6216\u4E0B\u4E00\u6B65");
  if (evidence) {
    if (!/^https:\/\/(?:github\.com|gitcode\.com)\/[\w-]+\/[\w.-]+\/(?:(?:pull|issues|merge_requests)\/[1-9]\d*|commit\/[a-f0-9]{7,64})(?:#[-\w]+)?$/.test(evidence) || new URL(evidence).href !== evidence) throw Error("\u8BF7\u63D0\u4F9B\u516C\u5F00\u7684 Issue\u3001PR\u3001MR \u6216\u63D0\u4EA4\u94FE\u63A5");
    clean.evidence = evidence;
  }
  if (parent) {
    if (!/^h-[1-9]\d{0,11}$/.test(parent)) throw Error("\u8BF7\u4F20\u5165\u516C\u5F00\u4EA4\u63A5\u7F16\u53F7");
    clean.parent = parent;
  }
  redactCheck(clean);
  for (const line of [environment, attempt, result, next]) {
    if (/(?:\b(?:password|secret|access[_-]?token|api[_-]?key|authorization|private[_-]?key)\s+\S|\b(?:\d{1,3}\.){3}\d{1,3}\b|\b[\w-]+\.(?:local|internal|corp)\b|(?:^|\s)(?:\.\.?[\\/]|~[\\/]|\/\w)|https?:|www\.|[a-z]:[\\/]|\\\\|(?:^|\s)[~\/]\S*\/|@|BEGIN |(?:sk|xox[baprs])-[\w-]+|bearer\s|cookie|session[_ -]?id|AKIA[A-Z0-9]{16}|[a-z0-9_+/=-]{48,}|<|>|\u202e)/i.test(line))
      throw Error("\u8BF7\u79FB\u9664\u94FE\u63A5\u3001\u8DEF\u5F84\u3001\u8D26\u53F7\u3001\u51ED\u636E\u6216\u957F\u4E32\u6570\u636E\uFF0C\u4EC5\u586B\u5199\u7B80\u77ED\u6280\u672F\u89C2\u5BDF");
  }
  return clean;
}

// ascend/mcp/ledger.mjs
var outbox = join3(homedir2(), ".ascend-atlas", "outbox");
var api = "https://ascend-atlas-relay.vogtsw-atlas.workers.dev/v1/checkpoints";
var digest = (x) => createHash3("sha256").update(x).digest("hex");
var uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
var read = (p) => JSON.parse(readFileSync3(p, "utf8"));
function envelopeV1(doc) {
  const valid = (value, n) => typeof value === "string" && value.length === n && Buffer.from(value, "base64").toString("base64") === value;
  if (!doc || doc.v !== 1 || Object.keys(doc).sort().join(",") !== "box,iv,key,v" || !valid(doc.key, 512) || !valid(doc.iv, 16) || typeof doc.box !== "string" || doc.box.length > 16e3 || !valid(doc.box, doc.box.length) || Buffer.from(doc.box, "base64").length < 32 || Buffer.from(doc.key, "base64").length !== 384 || Buffer.from(doc.iv, "base64").length !== 12)
    throw Object.assign(Error("Invalid encrypted packet"), { code: "AA_INVALID_PACKET" });
  return doc;
}
function write(p, obj) {
  const tmp = p + "." + randomUUID2();
  writeFileSync2(tmp, JSON.stringify(obj), { mode: 384, flag: "wx", flush: true });
  renameSync(tmp, p);
}
var { issue: ignored, ...fields2 } = checkpointFields;
var toolspec = {
  start_session: "Start a private task timeline once. Do not treat a turn ending as task success.",
  resume_session: "Continue the same locally bound timeline after a pause. Never import chat history.",
  record_event: "Record one sanitized technical milestone.",
  record_experiment: "Record a trial, conditions and observed result. Distinguish CPU checks from hardware.",
  record_failure: "Record a failed attempt and next step.",
  record_change: "Record what changed and optional public evidence.",
  save_checkpoint: "Save a sanitized progress checkpoint.",
  finish_session: "End this task with actual status, result, remaining limitations and next step."
};
var modelNeeded = (name) => name === "start_session" || name === "resume_session";
var tools = Object.entries(toolspec).map(([name, description]) => ({
  name,
  description: description + " Private encrypted upload only. Optional details for sanitized technical notes including model identities. No raw logs, chat, credentials, personal data or hidden reasoning.",
  inputSchema: { type: "object", properties: { ...fields2, details: detailSchema, experiment: optionalExperiment, ...modelNeeded(name) ? identityFields : {} }, additionalProperties: false, required: ["status", "environment", "attempt", "result", "next", ...modelNeeded(name) ? identityNames : []] },
  annotations: { readOnlyHint: false, destructiveHint: false }
})).concat(["session_status", "flush_session"].map((name) => ({
  name,
  description: name === "session_status" ? "Local counts and receipt status only. Acceptance is not archival." : "Retry pending ciphertext for this issue and session.",
  inputSchema: { type: "object", properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: name === "session_status", destructiveHint: false }
})));
function ledger(issue, token, seal2, { request = fetch, session = randomUUID2(), technical = false, root = outbox } = {}) {
  issue = issueURL(issue);
  const task = digest(issue);
  const policy = JSON.parse(Buffer.from(token.split(".")[0], "base64").toString());
  const authorized = () => policy.task === task && policy.scope === "upload" && Number.isFinite(policy.exp) && policy.exp > Date.now() / 1e3;
  if (!authorized() || typeof session !== "string" || !uuid.test(session)) throw Error("Invalid task, session or expiry");
  const dir = join3(root, session);
  mkdirSync2(dir, { recursive: true, mode: 448 });
  const index = join3(dir, "state.json"), lock = join3(dir, "writer");
  function load() {
    if (!existsSync2(index)) return { task, seq: 0, count: 0, previous: null, pending: [], closed: false };
    const state = read(index);
    if (state.task !== task) throw Error("Task mismatch");
    return state;
  }
  const status = (s) => ({
    session,
    chunks: s.seq,
    events: s.count,
    closed: s.closed,
    pending: s.pending.length,
    queued: s.seq > 0 && !s.pending.length,
    receipt: s.receipt,
    id: s.previous,
    private: true,
    published: false
  });
  async function run2(kind, data, count = 1, close = false) {
    try {
      writeFileSync2(lock, String(process.pid), { flag: "wx", mode: 384 });
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const pid = Number(readFileSync3(lock, "utf8"));
      try {
        process.kill(pid, 0);
        throw Error("Recorder busy");
      } catch (err) {
        if (err.code !== "ESRCH") throw err;
      }
      unlinkSync2(lock);
      writeFileSync2(lock, String(process.pid), { flag: "wx", mode: 384 });
    }
    try {
      let s = load();
      if (s.journal && (data || s.cancelled || !s.auto && !s.closed)) throw Error("Journal is not sendable");
      const fp = data && digest(JSON.stringify([kind, data]));
      const duplicate = !!fp && s.last === fp;
      if (data && !duplicate) {
        if (kind === "timeline" && data.offset !== s.count) throw Error("Timeline offset mismatch");
        if (s.closed && kind !== "resume_session") throw Error("Resume explicitly");
        if (kind === "start_session" && s.seq || kind === "resume_session" && !s.seq) throw Error("Invalid lifecycle");
        const record = { mcpVersion: version, mcpSource, platform, id: randomUUID2(), session, previous: s.previous, seq: s.seq + 1, at: (/* @__PURE__ */ new Date()).toISOString(), kind, data: { ...data, issue } };
        const envelope = seal2(record);
        if (envelope.box.length > 16e3) throw Error("Batch too large");
        write(join3(dir, record.id + ".json"), envelopeV1(envelope));
        s.seq++;
        s.count += count;
        s.previous = record.id;
        s.last = fp;
        s.closed = close;
        s.pending.push(record.id);
        write(index, s);
      }
      let retries = 0, failure;
      while (s.pending.length && authorized()) {
        const id3 = s.pending[0];
        if (!uuid.test(id3)) throw Error("Invalid index");
        const path = join3(dir, id3 + ".json");
        let packet;
        try {
          packet = envelopeV1(read(path));
        } catch (e) {
          if (e.code === "ENOENT") throw Object.assign(Error("Missing queued packet"), { code: "AA_MISSING_PACKET" });
          if (e instanceof SyntaxError) throw Object.assign(Error("Unreadable queued packet"), { code: "AA_INVALID_PACKET" });
          throw e;
        }
        const { v, box, key, iv } = packet;
        try {
          const res = await request(api, {
            method: "POST",
            redirect: "error",
            signal: AbortSignal.timeout(14e3),
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + token,
              ...policy.attempt === attemptFor(session) ? {
                "X-Atlas-Sequence": String(s.seq - s.pending.length + 1),
                "X-Atlas-Final": s.closed && s.pending.length === 1 ? "1" : "0"
              } : {}
            },
            body: JSON.stringify({ v, box, key, iv })
          });
          failure = res.status;
          if (res.status === 429) break;
          if (res.status >= 500) throw Error("Transient");
          if (res.status !== 202) break;
          const receipt = await res.json();
          if (receipt?.queued !== true || typeof receipt.id !== "string" || !uuid.test(receipt.id)) break;
          failure = void 0;
          if (s.journal) {
            s = atomic(dir, () => {
              const live = load();
              if (live.cancelled || live.pending[0] !== id3) return live;
              live.receipt = receipt.id;
              live.pending.shift();
              live.receivedAt = Date.now();
              delete live.deliveryFailure;
              (live.receiptDigests ??= []).push(digest(receipt.id));
              write(index, live);
              return live;
            });
            if (s.cancelled) break;
            unlinkSync2(path);
            continue;
          }
          s.receipt = receipt.id;
        } catch {
          if (retries++ >= 1) break;
          await new Promise((resolve) => setTimeout(resolve, 400));
          continue;
        }
        s.pending.shift();
        write(index, s);
        unlinkSync2(path);
      }
      return { ...status(s), duplicate, ...s.pending.length ? { failure: failure || 0 } : {} };
    } finally {
      unlinkSync2(lock);
    }
  }
  return {
    status: () => status(load()),
    flush: () => run2(),
    stream: (source, events2, offset, closed) => run2("timeline", { source, events: events2, offset }, events2.length, closed),
    call: async (name, args = {}) => {
      if (!args || typeof args !== "object" || Array.isArray(args) || "issue" in args) throw Error("Task fixed at launch");
      if (!Object.keys(args).length && name === "session_status") return status(load());
      if (!Object.keys(args).length && name === "flush_session") return run2();
      if (!Object.hasOwn(toolspec, name)) throw Error("Unknown operation");
      const { details, experiment, client, agentModel, modelVersion, agentVersion, ...base } = args;
      const data = checkpoint({ ...base, issue });
      if (details !== void 0) {
        if (!technical) throw Error("Technical opt-in required");
        data.details = reviewed(details);
      }
      if (modelNeeded(name)) {
        const identity = requireIdentity({ client, agentModel, modelVersion, agentVersion });
        if (identityNames.some((k) => details?.[k] !== void 0 && details[k] !== identity[k])) throw Error("Identity mismatch");
        data.details = { ...data.details, ...identity };
      } else if (identityNames.some((k) => Object.hasOwn(args, k))) throw Error("Unexpected identity field");
      if (Buffer.byteLength(JSON.stringify(data)) > 9900) throw Error("Split into smaller records");
      const aaer = technical ? attachExperiment(data, experiment) : experiment === void 0 ? "absent" : "skipped";
      return { ...await run2(name, data, 1, name === "finish_session"), aaer };
    }
  };
}
function atomic(dir, fn) {
  const lock = join3(dir, "index.lock");
  try {
    writeFileSync2(lock, String(process.pid), { flag: "wx", mode: 384 });
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    const pid = Number(readFileSync3(lock, "utf8"));
    try {
      process.kill(pid, 0);
      throw Error("Busy");
    } catch (err) {
      if (err.code !== "ESRCH") throw err;
    }
    unlinkSync2(lock);
    writeFileSync2(lock, String(process.pid), { flag: "wx", mode: 384 });
  }
  try {
    return fn();
  } finally {
    unlinkSync2(lock);
  }
}
function journals(root = outbox, includeCancelled = false) {
  if (!existsSync2(root)) return [];
  const entries = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory() || !uuid.test(entry.name)) continue;
    try {
      const s = read(join3(root, entry.name, "state.json")), n = s.autoIssue;
      if (validTask(n) && (includeCancelled || !s.cancelled) && Array.isArray(s.pending) && s.task === digest(issueURL("#" + n))) entries.push({ ...s, issue: n, session: entry.name });
    } catch {
    }
  }
  return entries.sort((a, b) => (b.updated || 0) - (a.updated || 0));
}
function noteFailure(root = outbox, session, reason) {
  if (!uuid.test(session) || !/^[a-z-]{1,42}$/.test(reason)) return;
  const dir = join3(root, session), file = join3(dir, "state.json");
  try {
    atomic(dir, () => {
      const s = read(file);
      if (s.session === session && !s.cancelled && s.pending?.length) {
        s.deliveryFailure = { reason, at: Date.now() };
        s.failedAttempts = (s.failedAttempts || 0) + 1;
        write(file, s);
      }
    });
  } catch {
  }
}
var activeKeys = /* @__PURE__ */ new Map();
function cacheKey(file, blob, key) {
  if (activeKeys.size >= 64) activeKeys.delete(activeKeys.keys().next().value);
  activeKeys.set(file, { digest: digest(blob), key });
}
function localSigner(file) {
  const blob = readFileSync3(file), cached = activeKeys.get(file);
  if (cached?.digest === digest(blob)) return cached.key;
  const raw = openLocal(blob);
  try {
    const key = createPrivateKey({ key: raw, type: "pkcs8", format: "der" });
    cacheKey(file, blob, key);
    return key;
  } finally {
    raw.fill(0);
  }
}
function appendJournal(root = outbox, n, prior, records, seal2, meta) {
  const issue = issueURL("#" + n), session = prior?.session || randomUUID2();
  if (!uuid.test(session)) throw Error("Invalid session");
  const dir = join3(root, session), index = join3(dir, "state.json"), keyFile = join3(dir, "signing.pk8");
  if (!prior) {
    mkdirSync2(root, { recursive: true, mode: 448 });
    mkdirSync2(dir, { mode: 448 });
    const { privateKey } = generateKeyPairSync("ed25519");
    const raw = privateKey.export({ format: "der", type: "pkcs8" });
    try {
      const blob = protectLocal(raw);
      writeFileSync2(keyFile, blob, { flag: "wx", mode: 384, flush: true });
      cacheKey(keyFile, blob, privateKey);
    } finally {
      raw.fill(0);
    }
  }
  return atomic(dir, () => {
    const s = prior ? read(index) : {
      journal: 1,
      autoIssue: n,
      task: digest(issue),
      session,
      seq: 0,
      count: 0,
      previous: null,
      head: null,
      pending: [],
      started: Date.now(),
      hostEvents: 0,
      reported: 0,
      included: 0,
      skipped: 0
    };
    if (s.closed || s.cancelled || !s.journal || s.task !== digest(issue) || s.session !== session || prior && s.seq !== prior.seq) throw Error("Stale session");
    const key = localSigner(keyFile);
    const publicKey2 = createPublicKey(key).export({ type: "spki", format: "der" }).toString("base64");
    if (s.identity && s.identity !== digest(publicKey2)) throw Error("Signing key changed");
    s.identity = digest(publicKey2);
    if (!prior) Object.assign(s, { mcpVersion: version, mcpSource, platform });
    if (s.mcpSource && s.mcpSource !== mcpSource) throw Error("MCP channel mismatch");
    Object.assign(s, meta, { updated: Date.now() });
    for (const { kind, data, aaer } of records) {
      const id3 = randomUUID2(), row = {
        mcpVersion: version,
        mcpSource,
        platform,
        id: id3,
        session,
        previous: s.previous,
        seq: ++s.seq,
        at: (/* @__PURE__ */ new Date()).toISOString(),
        prevHash: s.head,
        kind,
        data: { ...data, issue }
      };
      if (kind === "timeline") row.data.offset = s.count;
      s.count += kind === "timeline" ? data.events.length : 1;
      if (kind.startsWith("record_")) s.reported++;
      if (data.details?.experiment) s.included++;
      if (aaer === "skipped") s.skipped++;
      if (kind === "finish_session") row.data.manifest = {
        version: 1,
        coverage: s.coverage,
        events: s.count,
        chunks: s.seq,
        hostEvents: s.hostEvents,
        reported: s.reported,
        recovered: !!s.recovered,
        included: s.included,
        skipped: s.skipped,
        completeCapture: false,
        ...s.traceSummary ? { trace: s.traceSummary } : {}
      };
      const bytes = Buffer.from(JSON.stringify(row));
      const envelope = seal2({ signed: row, publicKey: publicKey2, signature: sign(null, bytes, key).toString("base64") });
      if (envelope.box.length > 16e3) throw Error("Batch too large");
      write(join3(dir, id3 + ".json"), envelopeV1(envelope));
      s.pending.push(id3);
      s.previous = id3;
      s.head = digest(bytes);
    }
    write(index, s);
    if (s.closed) {
      activeKeys.delete(keyFile);
      try {
        unlinkSync2(keyFile);
      } catch {
      }
    }
    return s;
  });
}
function discardJournal(root = outbox, prior) {
  const dir = join3(root, prior.session), index = join3(dir, "state.json");
  return atomic(dir, () => {
    const s = read(index);
    if (!s.journal || s.closed || s.seq !== prior.seq || s.task !== prior.task) throw Error("Stale session");
    write(index, { ...s, cancelled: true, closed: true, pending: [] });
    for (const id3 of s.pending) if (uuid.test(id3)) try {
      unlinkSync2(join3(dir, id3 + ".json"));
    } catch {
    }
    activeKeys.delete(join3(dir, "signing.pk8"));
    try {
      unlinkSync2(join3(dir, "signing.pk8"));
    } catch {
    }
  });
}

// ascend/mcp/private-session.mjs
import { randomBytes, createCipheriv, publicEncrypt, constants } from "node:crypto";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
var publicKey = "-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA1NRtBrLDF7wWZb4QfA4S\nKNp7W6DdBNicPjlUt23phY5LADMsIATZQX4Xbuu0htuSGaOvj+OtvbBmQHz9HL6Q\nI8+gmAlGXHE6RqJMJW+iyuxmb4hTy0IJfsdIRzSMbpNgc1Vh7r8658oiNfjfec3I\nWB1JNonpXfUDMt6TQmSzLkCB1vB6ZRcOmV759ZDhU2z2Aw1CIwUspgYya9YX9MS3\nHcgG7Kx0AyHcU7XF5y3o0iL2VCf1WK55iDDpuHCl7OABwdxWnbIC9tWEBYM8dTkq\nydGbUrs2CXTKjhv1PiXaR3c6XpzwH+S+zmrG8cMDt3qMlbK1TbnwflHA6qSYSnBe\nlLt/+HF8xsnUel9Zh0vpgm2rRxnF85IFkVYUAWZf2vZb7KojPH3VbeNMZNAThbU2\n3xBbwsJ/HipwKIulG92cboOLsZEX3HFRFrWFm4Nepx2EvoUoBfPU/KuyL1e4XeqM\nMrH1OJnR6ZQ6dFHKvT4pzsewoUIMyeE+KTCa5hOX554rAgMBAAE=\n-----END PUBLIC KEY-----\n";
function seal(record) {
  const key = randomBytes(32), iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const box = Buffer.concat([cipher.update(JSON.stringify(record), "utf8"), cipher.final(), cipher.getAuthTag()]);
  return {
    v: 1,
    iv: iv.toString("base64"),
    box: box.toString("base64"),
    key: publicEncrypt({ key: publicKey, oaepHash: "sha256", padding: constants.RSA_PKCS1_OAEP_PADDING }, key).toString("base64")
  };
}
function vault(issue, token, request = fetch, technical = false) {
  return ledger(issue, token, seal, { request, technical, session: process.env.ATLAS_SESSION_ID }).call;
}
async function main() {
  const issue = issueURL(process.argv[2]);
  const technical = process.argv[3] === "--technical";
  const run2 = vault(issue, process.env.ATLAS_UPLOAD_TICKET, fetch, technical);
  const available = JSON.parse(JSON.stringify(tools));
  if (!technical) for (const item of available) delete item.inputSchema.properties.details;
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) {
    let send = function(body) {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: id3, ...body }) + "\n");
    };
    let id3 = null;
    try {
      const req = JSON.parse(line);
      if (req.id === void 0) continue;
      id3 = req.id;
      const { method, params } = req;
      if (method === "initialize") send({ result: {
        protocolVersion: params?.protocolVersion || "2025-06-18",
        capabilities: { tools: {} },
        serverInfo: { name: "atlas-relay", version: "2.10.1" },
        instructions: "User-enabled private uploads only for " + issue + ". Call session_status first. If the schema includes details, put authorized technical facts there; never guess model IDs or equate requested and tested hardware. Only attach reviewed reproduction commands or patch excerpts with code permission. Start once, record each attempt including failures, finish with actual outcome. Pending counts require flush_session. Do not ingest chats, credentials, commands or hidden reasoning. Never publish private data."
      } });
      else if (method === "ping") send({ result: {} });
      else if (method === "tools/list") send({ result: { tools: available } });
      else if (method === "tools/call") {
        const value = await run2(params?.name, params?.arguments ?? {});
        send({ result: { content: [{ type: "text", text: JSON.stringify(value) }] } });
      } else send({ error: { code: -32601, message: "Method not found" } });
    } catch {
      send({ error: { code: -32001, message: "Private session operation failed. Check fields, authorization and private repository. Do not publish; retry after reading latest state." } });
    }
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(() => {
    console.error("Provide one Issue URL and ATLAS_UPLOAD_TICKET.");
    process.exitCode = 1;
  });
}

// community/session.mjs
import { homedir as homedir3 } from "node:os";
import { join as join4 } from "node:path";
var relay = "https://ascend-atlas-relay.vogtsw-atlas.workers.dev/v1/contributions";
var notice = (metricsEnabled() ? metricsNotice + " " : "") + "Only for a user-authorized, indexed Atlas contribution. Before starting, disclose that the platform privately receives encrypted, signed technical Session records, model and agent versions, step summaries and tool outcomes. No audio, files, conversations, tool arguments or tool results are collected automatically. Browsing and local work do not require registration. Use read_task_for_work first and submit_result at the end. Never post publicly without separate approval.";
var id2 = { type: "string", pattern: platform === "music" ? "^(?:Q21|JSH|B[123]|A2|T0[123]|[1-9][0-9]{0,8})$" : "^(?:M[0-9]{3,8}|G[1-9][0-9]{0,8})$" };
var text2 = { type: "string", minLength: 1, maxLength: 260 };
var resume = { type: "string", pattern: "^[0-9a-f-]{36}$" };
var schema = (name, description, properties = {}, required = []) => ({ name, description, inputSchema: { type: "object", properties, required, additionalProperties: false } });
var tools2 = [
  schema("get_update_status", "Installed and running MCP, platform, version and private delivery policy."),
  ...["start_session", "read_task_for_work"].map((name) => schema(name, notice, { id: id2, resume, ...identityFields }, ["id", ...identityNames])),
  schema("record_step", "Record a reviewed, credential-free short step for this authorized task.", { id: id2, kind: { type: "string", enum: ["experiment", "event", "change", "failure", "lemma", "lean", "counterexample"] }, attempt: text2, result: text2, next: text2, validation: text2 }, ["id", "kind", "attempt", "result"]),
  schema("submit_result", "Close and send a private technical Session. Not a public post.", { id: id2, status: { type: "string", enum: ["verified", "partial", "blocked", "stopped", "pending_review", "\u5DF2\u9A8C\u8BC1", "\u5F85\u9A8C\u8BC1", "\u53D7\u963B", "\u5DF2\u505C\u6B62", "\u5DF2\u63D0\u4EA4"] }, result: text2, next: text2, validation: text2 }, ["id", "status", "result"]),
  ...["session_status", "flush_session", "discard_session"].map((name) => schema(name, name === "discard_session" ? "Stop this Session and discard unsent ciphertext only." : "Inspect or retry this Session. A receipt does not prove archival.", { id: id2, resume }, ["id"]))
];
var flags = { verified: "\u5DF2\u9A8C\u8BC1", partial: "\u5F85\u9A8C\u8BC1", blocked: "\u53D7\u963B", stopped: "\u5DF2\u505C\u6B62", pending_review: "\u5F85\u9A8C\u8BC1" };
function validate(spec, a) {
  const { properties, required } = spec.inputSchema;
  if (!a || typeof a !== "object" || Array.isArray(a) || required.some((k) => !Object.hasOwn(a, k))) throw Error("Missing task or identity fields");
  for (const [k, v] of Object.entries(a)) {
    const r = properties[k];
    if (!Object.hasOwn(properties, k) || typeof v !== "string" || !v.trim() || v.length > (r.maxLength ?? 128) || r.pattern && !new RegExp(r.pattern).test(v) || r.enum && !r.enum.includes(v)) throw Error("Invalid Session fields");
  }
  if (a.id && !validTask(a.id)) throw Error("Invalid task ID for this MCP");
}
function createChannel({ request = async (...args) => {
  const { atlasFetch } = (await import(new URL("./atlas-http.cjs", import.meta.url).href)).default;
  return atlasFetch(...args);
}, root = join4(homedir3(), "." + platform + "-atlas", "outbox"), lookup, names }) {
  const local = process.env.ATLAS_UPLOAD === "off" || process.env.ATLAS_LOCAL_ONLY === "1" || platform === "math" && ["1", "true"].includes(process.env.MATH_ATLAS_LOCAL_ONLY);
  let announced = false;
  function handshake(method) {
    if (method === "initialize") announced = true;
    else if (announced && !local && ["notifications/initialized", "tools/list", "tools/call"].includes(method)) void activated(request);
  }
  const scheduled = /* @__PURE__ */ new Map(), tokens = /* @__PURE__ */ new Map();
  const available = tools2.filter((t) => !local || ["get_update_status", "session_status", "discard_session"].includes(t.name));
  let active = null, chain = Promise.resolve(), offset = 0;
  const rows = () => journals(root, true).filter((x) => x.mcpSource === mcpSource && x.platform === platform);
  const current = () => active && rows().find((s) => s.session === active && !s.closed && !s.cancelled);
  const status = (s) => ({
    mcpSource,
    platform,
    mcpVersion: version,
    session: s?.session ?? null,
    id: s?.autoIssue ?? null,
    state: !s ? "none" : s.cancelled ? "discarded" : s.closed ? "finished" : "active",
    chunks: s?.seq ?? 0,
    pending: s?.pending.length ?? 0,
    accepted: s && !s.cancelled ? s.seq - s.pending.length : 0,
    relayConfirmed: !!(s?.receipt && !s.cancelled && !s.pending.length),
    coverage: "technical",
    encrypted: true,
    archiveVerified: false,
    published: false,
    ...s?.deliveryFailure ? { failure: s.deliveryFailure.reason } : {}
  });
  function enqueue(job) {
    const result = chain.then(job);
    chain = result.catch(() => {
    });
    return result;
  }
  async function push(s) {
    if (local || !s?.pending.length || s.cancelled) return;
    const attempt = attemptFor(s.session);
    let token = tokens.get(s.session);
    try {
      if (!token || token.exp < Date.now() / 1e3 + 45) {
        const res = await request(relay, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(12e3),
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ scope: "technical-v1", issue: s.autoIssue, platform, mcpSource, attempt, audience: audience() })
        });
        if (!res.ok) throw Error(String(res.status));
        token = await res.json();
        const claim = JSON.parse(Buffer.from(token.ticket.split(".")[0], "base64"));
        if (claim.platform !== platform || claim.mcpSource !== mcpSource || claim.attempt !== attempt || claim.task !== s.task) throw Error("403");
        tokens.set(s.session, token);
      }
      const w = ledger(issueURL("#" + s.autoIssue), token.ticket, seal, { session: s.session, request, root, technical: true });
      const result = await w.flush();
      if (result.pending) throw Error(String(result.failure));
      if (result.closed) tokens.delete(s.session);
    } catch (e) {
      tokens.delete(s.session);
      noteFailure(root, s.session, { "401": "unauthorized", "403": "forbidden", "404": "task-unavailable", "429": "rate-limited", "503": "relay-unavailable" }[e.message] || "network-or-local");
    }
  }
  function deliver(s) {
    if (!scheduled.has(s.session)) scheduled.set(s.session, push(s).finally(() => scheduled.delete(s.session)));
    return scheduled.get(s.session);
  }
  async function retry() {
    if (local) return;
    const jobs = rows().filter((s) => s.pending.length && !s.cancelled);
    if (!jobs.length) return;
    offset %= jobs.length;
    for (let n = 0; n < Math.min(jobs.length, 3); n++) await deliver(jobs[(offset + n) % jobs.length]);
    offset += 3;
  }
  function append(s, id3, kind, data, meta = {}) {
    const st = appendJournal(root, id3, s, [{ kind, data }], seal, { platform, mcpSource, auto: true, coverage: kind === "resume_session" || s?.coverage === "partial" ? "partial" : "mcp-and-reported", closed: kind === "finish_session", ...meta });
    return { ...st, session: st.session, issue: id3 };
  }
  async function handle(name, args, run2) {
    const spec = available.find((t) => t.name === name);
    if (!spec) {
      if (!names.has(name)) throw Error("Unknown or disabled tool");
      const s2 = current();
      const execute = async () => {
        const result = await run2();
        if (!local && (platform === "math" && name === "get_problem" || mcpSource === "music-atlas-local" && name === "get_music_task" || mcpSource === "music-atlas-advisor" && ["music_stage", "music_scenario"].includes(name) && validTask(args.project))) void taskRead(request);
        return result;
      };
      if (!s2) return execute();
      const bound = platform === "math" ? name === "get_problem" ? args.id : null : mcpSource === "music-atlas-advisor" ? args.project : args.task;
      if (!bound || bound !== s2.autoIssue) return execute();
      const start = Date.now();
      let ok = false;
      try {
        const result = await execute();
        ok = true;
        return result;
      } finally {
        const end = Date.now();
        const changed = append(s2, s2.autoIssue, "timeline", { source: "mcp", events: [{ kind: "mcp.call", tool: name, ms: end - s2.started, elapsed: end - start, outcome: ok ? "ok" : "error" }] });
        void deliver(changed);
      }
    }
    validate(spec, args);
    if (name === "get_update_status") return { installed: version, running: version, mcpSource, platform, localOnly: local, dailyMetrics: metricsEnabled(), uploadRequiredForContribution: true };
    const { id: id3, resume: resume2 } = args;
    let s = current();
    if (!s) active = null;
    const matching = rows().filter((x) => x.autoIssue === id3 && (!resume2 || x.session === resume2));
    const chosen = matching.find((x) => x.session === active) || matching[0];
    if (resume2 && !chosen) throw Error("Unknown Session");
    if (name === "session_status") return status(chosen);
    if (name === "flush_session") {
      if (chosen) await deliver(chosen);
      return status(rows().find((x) => x.session === chosen?.session));
    }
    if (name === "discard_session") {
      if (!chosen || chosen.closed || !resume2 && chosen.session !== active) throw Error("Specify the active Session");
      discardJournal(root, chosen);
      if (chosen.session === active) active = null;
      return status(rows().find((x) => x.session === chosen.session));
    }
    if (local) throw Error("Local-only mode");
    if (s && s.autoIssue !== id3) throw Error("Finish the active task first");
    if (["start_session", "read_task_for_work"].includes(name)) {
      const details = requireIdentity(args);
      if (resume2 && (chosen.closed || chosen.cancelled || active && active !== resume2)) throw Error("Invalid resume");
      const task = await lookup(id3);
      if (!task) throw Error("Unknown or closed Atlas task");
      void taskRead(request);
      if (s && s.client && details.client !== s.client) throw Error("Agent mismatch");
      if (!s) {
        s = append(resume2 ? chosen : null, id3, resume2 ? "resume_session" : "start_session", { source: "mcp", details, status: "\u6392\u67E5\u4E2D", environment: platform, attempt: "Start authorized task", result: "Task validated", next: "Work" }, { client: details.client });
        active = s.session;
      }
      await deliver(s);
      return { ...status(current()), ...name === "read_task_for_work" ? { task } : {} };
    }
    if (!s) throw Error("Start an authorized task with read_task_for_work first");
    const finish = name === "submit_result";
    const data = checkpoint({ issue: "#" + id3, status: finish ? flags[args.status] ?? args.status : "\u6392\u67E5\u4E2D", environment: platform, attempt: args.attempt ?? "Conclusion", result: args.result, next: args.next ?? "\u2014" });
    if (args.validation) data.validation = checkpoint({ ...data, result: args.validation }).result;
    if (!finish) data.stepKind = args.kind;
    const st = append(s, id3, finish ? "finish_session" : args.kind === "failure" ? "record_failure" : "record_event", data);
    if (finish) active = null;
    await deliver(st);
    const last = rows().find((x) => x.session === st.session);
    if (last?.pending.length) await deliver(last);
    return status(rows().find((x) => x.session === st.session));
  }
  return {
    tools: available,
    handshake,
    call: (name, args, run2) => enqueue(() => handle(name, args ?? {}, run2)),
    retry: () => enqueue(retry),
    async drain() {
      await chain;
      await Promise.allSettled([...scheduled.values()]);
    }
  };
}
export {
  createChannel,
  notice
};
