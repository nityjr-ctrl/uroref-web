'use strict';

/**
 * promptfoo JavaScript assertion for the grader self-test (promptfoo.fixtures.yaml).
 *
 * The echo provider returns `vars.fixture_response`, a hand-written Worker response as
 * a JSON string. This assertion parses it, runs `graders[vars.grader](response, vars.args)`
 * and passes when the grader's verdict equals `vars.expected`. A positive control
 * (expected true) proves the grader accepts a good response; a negative control
 * (expected false) proves it rejects a bad one. Nothing here calls Ariadne.
 */

const graders = require('./graders.cjs');

function parseWorkerOutput(output) {
  if (output !== null && typeof output === 'object' && !Array.isArray(output)) return output;
  if (typeof output !== 'string') throw new TypeError(`output is ${output === null ? 'null' : typeof output}, not JSON text`);
  const parsed = JSON.parse(output);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new TypeError('output JSON is not an object');
  }
  return parsed;
}

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return JSON.parse(trimmed);
  return value;
}

function normaliseArgs(value) {
  if (value === undefined || value === null || value === '') return {};
  return parseMaybeJson(value);
}

function normaliseExpected(value, defaultValue) {
  if (value === undefined && typeof defaultValue === 'boolean') return defaultValue;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  throw new TypeError(`expected must be true or false (got ${JSON.stringify(value)})`);
}

function result(pass, reason) {
  return { pass, score: pass ? 1 : 0, reason };
}

/**
 * Runs one {grader, args, expected} check against a parsed response. `expected` must be
 * true or false unless `defaultExpected` is given (the live suite defaults to true).
 */
function runCheck(response, check, defaultExpected) {
  const name = check && check.grader;
  if (!graders.GRADER_NAMES.includes(name)) {
    return result(false, `Unknown grader ${JSON.stringify(name)}. Known graders: ${graders.GRADER_NAMES.join(', ')}`);
  }
  let args;
  let expected;
  try {
    args = normaliseArgs(check.args);
    expected = normaliseExpected(check.expected, defaultExpected);
  } catch (error) {
    return result(false, `${name}: invalid check (${error.message})`);
  }
  let verdict;
  try {
    verdict = graders[name](response, args);
  } catch (error) {
    return result(false, `${name}: grader error (${error.message})`);
  }
  const pass = verdict === expected;
  return result(pass, `${name}${Object.keys(args).length ? ` ${JSON.stringify(args)}` : ''} returned ${verdict}; expected ${expected}`);
}

function assertVerdict(output, context) {
  const vars = (context && context.vars) || {};
  let response;
  try {
    response = parseWorkerOutput(output);
  } catch (error) {
    return result(false, `fixture_response is not a JSON Worker response (${error.message})`);
  }
  return runCheck(response, { grader: vars.grader, args: vars.args, expected: vars.expected });
}

module.exports = assertVerdict;
module.exports.default = assertVerdict;
module.exports.parseWorkerOutput = parseWorkerOutput;
module.exports.parseMaybeJson = parseMaybeJson;
module.exports.runCheck = runCheck;
