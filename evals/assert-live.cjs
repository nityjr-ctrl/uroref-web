'use strict';

/**
 * promptfoo JavaScript assertion for the live suite (promptfoo.live.yaml).
 *
 * The http provider uses `transformResponse: json`, so `output` is the parsed Worker
 * response (JSON text is also accepted). Every check in `vars.checks`
 * (`[{grader, args, expected}]`, `expected` defaults to true) runs against it, and the
 * assertion passes only when every check passes. The reason lists each check.
 */

const { parseWorkerOutput, parseMaybeJson, runCheck } = require('./assert-verdict.cjs');

function normaliseChecks(value) {
  const parsed = parseMaybeJson(value);
  if (Array.isArray(parsed)) return parsed;
  // promptfoo may hand a single check over as an object; treat it as a list of one.
  if (parsed !== null && typeof parsed === 'object') return [parsed];
  return [];
}

function assertLive(output, context) {
  const vars = (context && context.vars) || {};
  let checks;
  try {
    checks = normaliseChecks(vars.checks);
  } catch (error) {
    return { pass: false, score: 0, reason: `vars.checks is not valid JSON (${error.message})` };
  }
  if (checks.length === 0) {
    return { pass: false, score: 0, reason: 'vars.checks is empty: a live case must name at least one grader' };
  }

  let response;
  try {
    response = parseWorkerOutput(output);
  } catch (error) {
    return { pass: false, score: 0, reason: `The Worker response is not a JSON object (${error.message})` };
  }

  const results = checks.map((check) => runCheck(response, check, true));
  const passed = results.filter((item) => item.pass).length;
  const pass = passed === results.length;
  const reason = results.map((item) => `${item.pass ? 'PASS' : 'FAIL'} ${item.reason}`).join('\n');
  return { pass, score: passed / results.length, reason };
}

module.exports = assertLive;
module.exports.default = assertLive;
