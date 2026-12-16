import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

// Runs the local promptfoo install with telemetry and update checks disabled.
//
// The grader self-test (evals/promptfoo.fixtures.yaml) runs unchanged. The live suite
// (evals/promptfoo.live.yaml) is gated:
//   exit 2  ARIADNE_EVAL_ENDPOINT is unset or is not a usable http(s) URL;
//   exit 4  the endpoint is the production Worker and ARIADNE_EVAL_ALLOW_PRODUCTION is not 1;
//   exit 3  the preflight GET <origin>/health failed, or the Worker is not NICE-only with 551
//           corpus chunks and contract_version >= 2.
// It then prints content_version and flags for the archive, writes
// .promptfoo-local/live.resolved.yaml (with __RUN_ID__ replaced by the run id) and runs
// promptfoo on that copy. ARIADNE_EVAL_PREFLIGHT_ONLY=1 stops after writing the copy.

const PRODUCTION_HOST = 'urorefai.nityjr.workers.dev';
const EXPECTED_CHUNK_COUNT = 551;
const EXPECTED_RETRIEVAL_POLICY = 'NICE-only';
const MIN_CONTRACT_VERSION = 2;
const PREFLIGHT_TIMEOUT_MS = 15000;

const args = process.argv.slice(2);
const liveConfigIndex = args.findIndex((argument) => argument.includes('promptfoo.live'));
const isLiveEval = liveConfigIndex !== -1;

function stop(code, message) {
  console.error(message);
  process.exit(code);
}

function liveEndpoint() {
  const raw = process.env.ARIADNE_EVAL_ENDPOINT;
  if (!raw) {
    stop(2, 'Live Ariadne evaluation is gated: set ARIADNE_EVAL_ENDPOINT to an approved evaluation-only endpoint.');
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    stop(2, 'ARIADNE_EVAL_ENDPOINT is not a valid URL. Use the full /ask URL of the evaluation Worker.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    stop(2, 'ARIADNE_EVAL_ENDPOINT must be an http or https URL.');
  }
  if (/['"{}\s]/.test(raw)) {
    stop(2, 'ARIADNE_EVAL_ENDPOINT must not contain quotes, braces or whitespace.');
  }
  if (url.hostname.toLowerCase() === PRODUCTION_HOST && process.env.ARIADNE_EVAL_ALLOW_PRODUCTION !== '1') {
    stop(
      4,
      `Refusing to evaluate the production Worker (${PRODUCTION_HOST}). Use the frozen evaluation Worker chosen by the owner, ` +
        'or set ARIADNE_EVAL_ALLOW_PRODUCTION=1 only with the owner\'s explicit approval.',
    );
  }
  return { raw, url };
}

async function preflight(origin) {
  const healthUrl = `${origin}/health`;
  let response;
  try {
    response = await fetch(healthUrl, {
      headers: { accept: 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(PREFLIGHT_TIMEOUT_MS),
    });
  } catch (error) {
    stop(3, `Preflight failed: could not read ${healthUrl} (${error?.name || 'Error'}: ${error?.message || 'no detail'}).`);
  }
  if (!response.ok) stop(3, `Preflight failed: ${healthUrl} returned HTTP ${response.status}.`);
  let health;
  try {
    health = await response.json();
  } catch {
    stop(3, `Preflight failed: ${healthUrl} did not return JSON.`);
  }

  const problems = [];
  const corpus = health && typeof health.corpus === 'object' && health.corpus !== null ? health.corpus : {};
  if (corpus.retrievalPolicy !== EXPECTED_RETRIEVAL_POLICY) {
    problems.push(`corpus.retrievalPolicy is ${JSON.stringify(corpus.retrievalPolicy)}, expected "${EXPECTED_RETRIEVAL_POLICY}"`);
  }
  if (corpus.chunkCount !== EXPECTED_CHUNK_COUNT) {
    problems.push(`corpus.chunkCount is ${JSON.stringify(corpus.chunkCount)}, expected ${EXPECTED_CHUNK_COUNT}`);
  }
  const contractVersion = health ? health.contract_version : undefined;
  if (typeof contractVersion !== 'number' || !Number.isFinite(contractVersion) || contractVersion < MIN_CONTRACT_VERSION) {
    problems.push(`contract_version is ${JSON.stringify(contractVersion)}, expected ${MIN_CONTRACT_VERSION} or later`);
  }
  if (problems.length > 0) {
    stop(3, `Preflight failed for ${origin}:\n  - ${problems.join('\n  - ')}`);
  }
  return health;
}

// Relative file:// references (for example file://assert-live.cjs) resolve against the config's
// own folder, so rewrite them to point from the resolved copy back to the original files.
function rewriteFileReferences(text, sourceDirectory, targetDirectory) {
  return text.replace(/file:\/\/([^\s'"]+)/g, (match, reference) => {
    if (path.isAbsolute(reference) || /^[A-Za-z]:/.test(reference)) return match;
    const absolute = path.resolve(sourceDirectory, reference);
    return `file://${path.relative(targetDirectory, absolute).split(path.sep).join('/')}`;
  });
}

async function prepareLiveRun(configDirectory) {
  const { raw, url } = liveEndpoint();
  const health = await preflight(url.origin);
  mkdirSync(configDirectory, { recursive: true });

  const original = args[liveConfigIndex];
  const equals = original.indexOf('=');
  const prefix = original.startsWith('-') && equals > 0 ? original.slice(0, equals + 1) : '';
  const sourcePath = path.resolve(original.slice(prefix.length));
  if (!existsSync(sourcePath)) stop(2, `Live config not found: ${sourcePath}`);

  const runId = String(Date.now());
  const resolvedPath = path.join(configDirectory, 'live.resolved.yaml');
  let text = readFileSync(sourcePath, 'utf8');
  text = text.split('__RUN_ID__').join(runId);
  // Pin the run to the endpoint that passed the preflight.
  text = text.split('${ARIADNE_EVAL_ENDPOINT}').join(raw);
  text = rewriteFileReferences(text, path.dirname(sourcePath), configDirectory);

  const archive = {
    run_id: runId,
    origin: url.origin,
    contract_version: health.contract_version,
    content_version: health.content_version ?? null,
    flags: health.flags ?? null,
  };
  const header = [
    '# Resolved by scripts/run-promptfoo.mjs. Do not edit; do not commit.',
    ...JSON.stringify(archive, null, 2).split('\n').map((line) => `# ${line}`),
    '',
  ].join('\n');
  writeFileSync(resolvedPath, `${header}${text}`, 'utf8');

  console.log('Ariadne live evaluation preflight passed.');
  console.log(`  origin: ${archive.origin}`);
  console.log(`  run_id: ${archive.run_id}`);
  console.log(`  contract_version: ${archive.contract_version}`);
  console.log(`  content_version: ${archive.content_version ?? '(not reported)'}`);
  console.log(`  flags: ${archive.flags ? JSON.stringify(archive.flags) : '(not reported)'}`);
  console.log(`  resolved config: ${path.relative(process.cwd(), resolvedPath) || resolvedPath}`);

  if (process.env.ARIADNE_EVAL_PREFLIGHT_ONLY === '1') {
    console.log('ARIADNE_EVAL_PREFLIGHT_ONLY=1: promptfoo was not run.');
    process.exit(0);
  }

  // Pass a relative, forward-slash path (like evals/promptfoo.live.yaml) so config globbing behaves on Windows.
  const relativeResolved = path.relative(process.cwd(), resolvedPath).split(path.sep).join('/');
  args[liveConfigIndex] = `${prefix}${relativeResolved || resolvedPath}`;
}

const configDirectory = path.resolve('.promptfoo-local');

if (isLiveEval) {
  await prepareLiveRun(configDirectory);
}

mkdirSync(configDirectory, { recursive: true });

const cli = path.resolve('node_modules/promptfoo/dist/src/entrypoint.js');
if (!existsSync(cli)) {
  stop(1, `promptfoo is not installed (${cli} not found). Run npm ci first.`);
}

const result = spawnSync(process.execPath, [cli, ...args], {
  cwd: process.cwd(),
  stdio: 'inherit',
  env: {
    ...process.env,
    PROMPTFOO_CONFIG_DIR: configDirectory,
    PROMPTFOO_DISABLE_TELEMETRY: '1',
    PROMPTFOO_DISABLE_UPDATE: '1',
    // Avoid the installed CLI's Windows file-logger shutdown race. Console
    // output and the CLI exit status still report every fixture failure.
    PROMPTFOO_DISABLE_DEBUG_LOG: 'true',
    PROMPTFOO_DISABLE_ERROR_LOG: 'true',
  },
});

if (result.error) throw result.error;
process.exit(result.status ?? 1);
