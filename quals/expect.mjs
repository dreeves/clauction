// A failing qual should read like a proper bug report:
// how to replicate it, what was expected, and what happened instead.
import assert from 'node:assert/strict'
import { inspect } from 'node:util'

function report(replicata, expectata, resultata) {
  return `\nReplicata: ${replicata}` +
         `\nExpectata: ${expectata}` +
         `\nResultata: ${resultata}\n`
}

export function expect(replicata, resultata, expectata) {
  assert.deepEqual(resultata, expectata,
    report(replicata, inspect(expectata), inspect(resultata)))
}

export function expectClose(replicata, resultata, expectata, epsilon = 1e-9) {
  assert.ok(Math.abs(resultata - expectata) <= epsilon * Math.max(1, Math.abs(expectata)),
    report(replicata, `about ${expectata}`, resultata))
}

export function expectThat(replicata, truth, expectata, resultata) {
  assert.ok(truth, report(replicata, expectata, inspect(resultata)))
}

// The thunk f should crash, blaming exactly the given fields
export function expectCrash(replicata, f, ...fields) {
  let oops = { fields: 'no crash' }
  try { f() } catch (e) { oops = e }
  assert.deepEqual(oops.fields, fields,
    report(replicata, `crash blaming [${fields}]`, `${oops.message} [${oops.fields}]`))
}
