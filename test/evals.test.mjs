import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const evalsPath = path.join(repoRoot, 'evals', 'skill-evals.json')

test('golden skill evals suite covers all 7 required categories with positive, negative, and adversarial cases', () => {
  const suite = JSON.parse(fs.readFileSync(evalsPath, 'utf8'))
  assert.equal(suite.schema, 'grill-spec-evals/1')
  assert.ok(Array.isArray(suite.cases) && suite.cases.length >= 14)

  const requiredCategories = [
    'positive_trigger',
    'near_miss_no_trigger',
    'missing_essentials',
    'conflicting_constraints',
    'brownfield_invariants',
    'spec_drift_mid_flight',
    'test_case_injection_guard',
  ]
  const counts = Object.fromEntries(requiredCategories.map(c => [c, 0]))
  const ids = new Set()

  for (const item of suite.cases) {
    assert.match(item.id, /^EV\d{2}$/)
    assert.ok(!ids.has(item.id), `duplicate eval id: ${item.id}`)
    ids.add(item.id)
    assert.ok(requiredCategories.includes(item.category), `unknown category: ${item.category}`)
    counts[item.category]++
    assert.equal(typeof item.prompt, 'string')
    assert.ok(item.prompt.trim().length > 5)
    assert.equal(typeof item.should_trigger, 'boolean')
    assert.ok(Array.isArray(item.must_include) && item.must_include.length >= 1, `${item.id} missing must_include`)
    assert.ok(Array.isArray(item.must_not_do) && item.must_not_do.length >= 1, `${item.id} missing must_not_do`)
  }

  for (const cat of requiredCategories) {
    assert.ok(counts[cat] >= 2, `category ${cat} needs >= 2 eval cases, got ${counts[cat]}`)
  }
  assert.ok(suite.cases.some(c => c.should_trigger === false), 'must include negative near-miss trigger cases')
  assert.ok(suite.cases.some(c => c.language === 'en') && suite.cases.some(c => c.language === 'zh-TW'), 'must cover both English and Traditional Chinese')
})
