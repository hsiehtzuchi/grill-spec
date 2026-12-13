import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateRelease, parseFrontmatter, parseAgensiFields } from '../tools/validate-release.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

function copyFixture(dest) {
  for (const rel of [
    '.claude-plugin/plugin.json',
    '.claude-plugin/marketplace.json',
    'skills/grill-spec/SKILL.md',
    'skills/grill-spec/references/examples.md',
    'skills/grill-spec/references/gotchas.md',
    'skills/grill-spec/references/workflow.md',
    'skills/grill-spec/scripts/workflow.mjs',
    'rules/grill-spec/SKILL.md',
    'tools/workflow.mjs',
    'docs/agensi-listing.md',
  ]) {
    const src = path.join(repoRoot, rel)
    const dst = path.join(dest, rel)
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.copyFileSync(src, dst)
  }
  const plugin = JSON.parse(fs.readFileSync(path.join(repoRoot, '.claude-plugin/plugin.json'), 'utf8'))
  const zipRel = `dist/grill-spec-v${plugin.version}.zip`
  if (fs.existsSync(path.join(repoRoot, zipRel))) {
    fs.mkdirSync(path.join(dest, 'dist'), { recursive: true })
    fs.copyFileSync(path.join(repoRoot, zipRel), path.join(dest, zipRel))
  }
}

test('parseFrontmatter reads grill-spec SKILL.md fields within limits', () => {
  const text = fs.readFileSync(path.join(repoRoot, 'skills/grill-spec/SKILL.md'), 'utf8')
  const parsed = parseFrontmatter(text)
  assert.ok(parsed)
  assert.equal(parsed.fields.name, 'grill-spec')
  assert.ok(parsed.fields.description.length > 50 && parsed.fields.description.length <= 1024)
  assert.ok(parsed.fields.summary.length > 20 && parsed.fields.summary.length <= 300)
})

test('validateRelease blocks when version field is missing (E3)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grill-spec-e3-ver-'))
  try {
    copyFixture(tmp)
    const pPath = path.join(tmp, '.claude-plugin/plugin.json')
    const p = JSON.parse(fs.readFileSync(pPath, 'utf8'))
    delete p.version
    fs.writeFileSync(pPath, JSON.stringify(p, null, 2))
    const report = validateRelease(tmp)
    assert.equal(report.status, 'blocked')
    assert.ok(report.summary.failed >= 1)
    assert.equal(report.results.find(r => r.id === 'G1').status, 'fail')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('validateRelease blocks when Agensi listing contains external URL or unverified claim (E2)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grill-spec-e2-url-'))
  try {
    copyFixture(tmp)
    const lPath = path.join(tmp, 'docs/agensi-listing.md')
    const md = fs.readFileSync(lPath, 'utf8').replace(
      'Grill Spec solves all three',
      'Grill Spec automatically publishes specs and lives at https://github.com/hsiehtzuchi/grill-spec'
    )
    fs.writeFileSync(lPath, md)
    const fields = parseAgensiFields(md)
    assert.match(fields.description, /github\.com/)
    const report = validateRelease(tmp)
    assert.equal(report.status, 'blocked')
    assert.equal(report.results.find(r => r.id === 'A2').status, 'fail')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('validateRelease blocks when an orphaned reference file is not linked from SKILL.md (E6)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grill-spec-e6-orphan-'))
  try {
    copyFixture(tmp)
    fs.writeFileSync(path.join(tmp, 'skills/grill-spec/references/unreferenced.md'), '# Orphan\n')
    const report = validateRelease(tmp)
    assert.equal(report.status, 'blocked')
    assert.equal(report.results.find(r => r.id === 'S2').status, 'fail')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('validateRelease blocks when SKILL.md exceeds compact token/line budget', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grill-spec-budget-'))
  try {
    copyFixture(tmp)
    const sPath = path.join(tmp, 'skills/grill-spec/SKILL.md')
    fs.appendFileSync(sPath, '\n' + 'extra line\n'.repeat(100))
    const report = validateRelease(tmp)
    assert.equal(report.status, 'blocked')
    assert.equal(report.results.find(r => r.id === 'S1').status, 'fail')
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})
