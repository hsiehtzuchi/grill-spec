#!/usr/bin/env node
// Build a clean standalone ZIP archive for Agensi / manual skill distribution.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const skillDir = path.join(root, 'skills', 'grill-spec')
const pluginJsonPath = path.join(root, '.claude-plugin', 'plugin.json')
const syncFlag = process.argv.includes('--sync')

const plugin = JSON.parse(fs.readFileSync(pluginJsonPath, 'utf8'))
const version = plugin.version
if (!/^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(version || '')) {
  throw new Error(`Invalid semver version in .claude-plugin/plugin.json: ${version}`)
}

const syncPairs = [
  [path.join(root, 'tools', 'workflow.mjs'), path.join(skillDir, 'scripts', 'workflow.mjs')],
  [path.join(skillDir, 'SKILL.md'), path.join(root, 'rules', 'grill-spec', 'SKILL.md')],
]

for (const [src, dst] of syncPairs) {
  const srcBytes = fs.readFileSync(src)
  const dstBytes = fs.existsSync(dst) ? fs.readFileSync(dst) : null
  if (!dstBytes || !srcBytes.equals(dstBytes)) {
    if (syncFlag) {
      fs.mkdirSync(path.dirname(dst), { recursive: true })
      fs.writeFileSync(dst, srcBytes)
      console.log(`Synced ${path.relative(root, src)} -> ${path.relative(root, dst)}`)
    } else {
      throw new Error(
        `Out of sync: ${path.relative(root, src)} != ${path.relative(root, dst)} (re-run with --sync)`
      )
    }
  }
}

const allowedFiles = [
  'SKILL.md',
  'references/examples.md',
  'references/gotchas.md',
  'references/workflow.md',
  'scripts/workflow.mjs',
]

const missing = allowedFiles.filter(rel => !fs.existsSync(path.join(skillDir, rel)))
if (missing.length) {
  throw new Error(`Missing required skill files: ${missing.join(', ')}`)
}

const distDir = path.join(root, 'dist')
fs.mkdirSync(distDir, { recursive: true })
const zipPath = path.join(distDir, `grill-spec-v${version}.zip`)
if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath)

const pyScript = `
import os, sys, zipfile
root_dir, zip_path = sys.argv[1], sys.argv[2]
files = sys.argv[3:]
with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
    for rel in sorted(files):
        full = os.path.join(root_dir, rel)
        arcname = os.path.join("grill-spec", rel)
        info = zipfile.ZipInfo(arcname, date_time=(2026, 1, 1, 0, 0, 0))
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = (0o644 & 0xFFFF) << 16
        with open(full, "rb") as f:
            zf.writestr(info, f.read())
`

execFileSync('/usr/bin/python3', ['-I', '-c', pyScript, skillDir, zipPath, ...allowedFiles], {
  stdio: 'inherit',
})

const zipBytes = fs.readFileSync(zipPath)
const digest = createHash('sha256').update(zipBytes).digest('hex')
console.log(`Built ${path.relative(root, zipPath)} (${zipBytes.length} bytes, sha256=${digest})`)
for (const rel of allowedFiles) {
  const size = fs.statSync(path.join(skillDir, rel)).size
  console.log(`  - grill-spec/${rel} (${size} bytes)`)
}
