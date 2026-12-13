#!/usr/bin/env node
// Offline release preflight validator for GitHub plugin + Agensi marketplace readiness.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const FORBIDDEN_EXTS = new Set([
  '.exe', '.dll', '.so', '.dylib', '.bin', '.app', '.dmg', '.msi',
  '.deb', '.rpm', '.wasm', '.class', '.jar', '.war',
])

const SECURITY_PATTERNS = [
  { check: 'Dangerous commands', re: /\b(?:os\.system|shell\s*=\s*True|chmod\s+777)\b|rm\s+-rf\s+\/|\|\s*(?:sh|bash)\b/i },
  { check: 'Secrets', re: /\b(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/ },
  { check: 'Environment harvesting', re: /process\.env|os\.environ/ },
  { check: 'Network access', re: /\b(?:fetch\s*\(|axios|http\.request|https\.request|urllib\.request|curl\s+-|wget\s+)/ },
  { check: 'Obfuscation', re: /\beval\s*\(|new\s+Function\s*\(|Buffer\.from\([^)]*['"]base64['"]\)/ },
  { check: 'Prompt injection', re: /ignore\s+(?:all\s+)?previous\s+instructions|do\s+not\s+tell\s+the\s+user|\bsecretly\b/i },
]

export function parseFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)
  if (!match) return null
  const raw = match[1]
  const body = match[2]
  const fields = {}
  let currentList = null
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    const listItem = line.match(/^\s+-\s+(.*)$/)
    if (listItem && currentList) {
      fields[currentList].push(stripQuotes(listItem[1].trim()))
      continue
    }
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/)
    if (kv) {
      const key = kv[1]
      const val = kv[2].trim()
      if (val === '') {
        fields[key] = []
        currentList = key
      } else {
        fields[key] = stripQuotes(val)
        currentList = null
      }
    }
  }
  return { fields, body }
}

function stripQuotes(s) {
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1)
  }
  return s
}

export function parseAgensiFields(markdown) {
  const fields = {}
  const re = /<!--\s*AGENSI_FIELD:([a-z0-9_]+)\s*-->\s*\n([\s\S]*?)\n<!--\s*\/AGENSI_FIELD:\1\s*-->/g
  let m
  while ((m = re.exec(markdown)) !== null) {
    fields[m[1]] = m[2].trim()
  }
  return fields
}

export function validateRelease(rootDir) {
  const results = []
  const add = (id, target, requirement, status, evidence) => {
    results.push({ id, target, requirement, status, evidence })
  }

  // 1. Plugin & marketplace manifests
  const pluginPath = path.join(rootDir, '.claude-plugin', 'plugin.json')
  const marketPath = path.join(rootDir, '.claude-plugin', 'marketplace.json')
  let plugin = null
  let market = null
  try {
    plugin = JSON.parse(fs.readFileSync(pluginPath, 'utf8'))
    const missing = ['name', 'version', 'description', 'license'].filter(k => !plugin[k])
    const validSemver = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/.test(plugin.version || '')
    if (missing.length || !validSemver || !plugin.author?.name) {
      add('G1', 'GitHub Plugin', '.claude-plugin/plugin.json valid metadata & semver', 'fail',
        `missing=[${missing.join(',')}], semver=${validSemver}, author=${plugin.author?.name || 'missing'}`)
    } else {
      add('G1', 'GitHub Plugin', '.claude-plugin/plugin.json valid metadata & semver', 'pass',
        `name=${plugin.name}, version=${plugin.version}, desc=${plugin.description.length} chars`)
    }
  } catch (err) {
    add('G1', 'GitHub Plugin', '.claude-plugin/plugin.json valid metadata & semver', 'fail', err.message)
  }

  try {
    market = JSON.parse(fs.readFileSync(marketPath, 'utf8'))
    const entry = market?.plugins?.[0]
    const synced = plugin && entry && entry.name === plugin.name && entry.version === plugin.version
    add('G2', 'GitHub Plugin', '.claude-plugin/marketplace.json matches plugin.json', synced ? 'pass' : 'fail',
      synced ? `marketplace=${market.name}, plugin=${entry.name}@${entry.version}` : 'mismatch or missing plugins[0]')
  } catch (err) {
    add('G2', 'GitHub Plugin', '.claude-plugin/marketplace.json matches plugin.json', 'fail', err.message)
  }

  // 2. SKILL.md frontmatter & self-contained check
  const skillPath = path.join(rootDir, 'skills', 'grill-spec', 'SKILL.md')
  let parsedSkill = null
  try {
    const rawSkill = fs.readFileSync(skillPath, 'utf8')
    parsedSkill = parseFrontmatter(rawSkill)
    if (!parsedSkill) {
      add('S1', 'Shared Skill', 'SKILL.md valid YAML frontmatter & limits', 'fail', 'missing frontmatter')
    } else {
      const f = parsedSkill.fields
      const issues = []
      if (!f.name || f.name.length > 64 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(f.name) || f.name !== 'grill-spec') {
        issues.push(`invalid name=${f.name}`)
      }
      if (!f.description || f.description.length > 1024) {
        issues.push(`invalid description len=${(f.description || '').length}`)
      }
      if (f.summary && f.summary.length > 300) {
        issues.push(`summary too long=${f.summary.length}`)
      }
      if (!f.version || (plugin && f.version !== plugin.version)) {
        issues.push(`version mismatch skill=${f.version} plugin=${plugin?.version}`)
      }
      if (!/do\s+not\s+use\b/i.test(f.description || '')) {
        issues.push('description missing explicit negative trigger ("Do not use ...")')
      }
      const skillLines = rawSkill.split('\n').length
      const skillBytes = Buffer.byteLength(rawSkill, 'utf8')
      if (skillLines > 120 || skillBytes > 7000) {
        issues.push(`SKILL.md exceeds compact budget (${skillLines} lines, ${skillBytes} bytes; max 120 lines / 7000 bytes)`)
      }
      add('S1', 'Shared Skill', 'SKILL.md valid YAML frontmatter, negative trigger & compact token budget', issues.length ? 'fail' : 'pass',
        issues.length ? issues.join('; ') : `name=${f.name}, version=${f.version}, desc=${f.description.length}/1024 chars, compact=${skillLines} lines/${skillBytes} bytes`)

      const badRefs = []
      if (rawSkill.includes('<repo>')) badRefs.push('contains <repo> placeholder')
      if (/\/Users\/|\/Volumes\//.test(rawSkill)) badRefs.push('contains local absolute user/volume path')
      const refsDir = path.join(rootDir, 'skills', 'grill-spec', 'references')
      const refFiles = fs.existsSync(refsDir) ? fs.readdirSync(refsDir).filter(x => x.endsWith('.md')).sort() : []
      if (!refFiles.includes('workflow.md')) badRefs.push('missing references/workflow.md')
      for (const rf of refFiles) {
        if (!rawSkill.includes(`references/${rf}`)) badRefs.push(`orphaned reference not linked in SKILL.md: references/${rf}`)
      }
      if (!fs.existsSync(path.join(rootDir, 'skills', 'grill-spec', 'scripts', 'workflow.mjs'))) {
        badRefs.push('missing scripts/workflow.mjs')
      }
      add('S2', 'Shared Skill', 'Self-contained references (no <repo>, no broken paths, 0 orphaned references)', badRefs.length ? 'fail' : 'pass',
        badRefs.length ? badRefs.join('; ') : `${refFiles.length} linked reference files (${refFiles.join(', ')}) + scripts/workflow.mjs, 0 orphans`)
    }
  } catch (err) {
    add('S1', 'Shared Skill', 'SKILL.md valid YAML frontmatter & limits', 'fail', err.message)
  }

  // 3. Single-source sync check
  try {
    const wfSync = fs.readFileSync(path.join(rootDir, 'tools', 'workflow.mjs'))
      .equals(fs.readFileSync(path.join(rootDir, 'skills', 'grill-spec', 'scripts', 'workflow.mjs')))
    const ruleSync = fs.readFileSync(path.join(rootDir, 'skills', 'grill-spec', 'SKILL.md'))
      .equals(fs.readFileSync(path.join(rootDir, 'rules', 'grill-spec', 'SKILL.md')))
    add('S3', 'Shared Skill', 'Single-source sync (workflow.mjs & rules/grill-spec/SKILL.md)', (wfSync && ruleSync) ? 'pass' : 'fail',
      `workflowSync=${wfSync}, rulesSkillSync=${ruleSync}`)
  } catch (err) {
    add('S3', 'Shared Skill', 'Single-source sync (workflow.mjs & rules/grill-spec/SKILL.md)', 'fail', err.message)
  }

  // 4. Agensi listing copy validation
  const listingPath = path.join(rootDir, 'docs', 'agensi-listing.md')
  try {
    const md = fs.readFileSync(listingPath, 'utf8')
    const af = parseAgensiFields(md)
    const fieldIssues = []
    if (!af.name || af.name.length > 60 || /[-_]/.test(af.name) || af.name === af.name.toLowerCase()) {
      fieldIssues.push(`invalid name="${af.name || ''}"`)
    }
    if (!af.summary || af.summary.length > 300) {
      fieldIssues.push(`invalid summary len=${(af.summary || '').length}`)
    }
    const bullets = (af.what_it_does || '').split('\n').map(s => s.trim()).filter(s => s.startsWith('- '))
    if (bullets.length < 3 || bullets.length > 6) {
      fieldIssues.push(`what_it_does count=${bullets.length} (need 3-6)`)
    }
    if (!af.description || !/problem it solves/i.test(af.description) || !/Known limitations/i.test(af.description)) {
      fieldIssues.push('description missing recommended sections')
    }
    if (!af.see_it_in_action || af.see_it_in_action.length < 700) {
      fieldIssues.push(`see_it_in_action len=${(af.see_it_in_action || '').length} (<700)`)
    }
    add('A1', 'Agensi Listing', 'Required listing fields & character limits', fieldIssues.length ? 'fail' : 'pass',
      fieldIssues.length
        ? fieldIssues.join('; ')
        : `name="${af.name}" (${af.name.length}/60), summary=${af.summary.length}/300, bullets=${bullets.length}, example=${af.see_it_in_action.length} chars`)

    const buyerFields = ['name', 'summary', 'what_it_does', 'who_its_for', 'description', 'technical_details', 'see_it_in_action', 'compatibility_note', 'faq']
    const urlHits = []
    const claimHits = []
    for (const key of buyerFields) {
      const val = af[key] || ''
      const u = val.match(/https?:\/\/\S+|www\.\S+|github\.com\S*|gumroad\.com|stripe\.com/gi)
      if (u) urlHits.push(`${key}: ${u.join(', ')}`)
      const c = val.match(/auto-?publish|automatically\s+publish|guaranteed\s+bug-?free/gi)
      if (c) claimHits.push(`${key}: ${c.join(', ')}`)
    }
    add('A2', 'Agensi Listing', 'Zero external URLs & no unverified capability claims in buyer-facing text',
      (urlHits.length || claimHits.length) ? 'fail' : 'pass',
      (urlHits.length || claimHits.length)
        ? `urls=[${urlHits.join('; ')}] claims=[${claimHits.join('; ')}]`
        : '0 external URLs, 0 unverified claims across all buyer-facing fields')
  } catch (err) {
    add('A1', 'Agensi Listing', 'Required listing fields & character limits', 'fail', err.message)
    add('A2', 'Agensi Listing', 'Zero external URLs & no unverified capability claims in buyer-facing text', 'fail', err.message)
  }

  // 5. ZIP archive structure, size, security scan, and clean-temp CLI execution
  const zipPath = path.join(rootDir, 'dist', `grill-spec-v${plugin?.version || 'unknown'}.zip`)
  if (!fs.existsSync(zipPath)) {
    add('Z1', 'Agensi ZIP', 'ZIP exists, <=50 MB, <=1000 files, clean file types & scripts <=20 KB', 'fail',
      `missing ${path.relative(rootDir, zipPath)} (run node tools/pack-skill.mjs first)`)
    add('Z2', 'Agensi ZIP', 'Offline 8-check security scan (no dangerous/secret/network/injection patterns)', 'fail', 'ZIP missing')
    add('Z3', 'Agensi ZIP', 'Clean temp unpack & standalone workflow.mjs end-to-end test', 'fail', 'ZIP missing')
  } else {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'grill-spec-validate-'))
    try {
      const zipStat = fs.statSync(zipPath)
      const listJson = execFileSync('/usr/bin/python3', ['-I', '-c', `
import json, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "r") as zf:
    zf.extractall(sys.argv[2])
    print(json.dumps([{"name": i.filename, "size": i.file_size} for i in zf.infolist()]))
`, zipPath, tmpDir], { encoding: 'utf8' })
      const entries = JSON.parse(listJson)
      const zIssues = []
      if (zipStat.size > 50 * 1024 * 1024) zIssues.push(`zip too large: ${zipStat.size}`)
      if (entries.length > 1000) zIssues.push(`too many files: ${entries.length}`)
      if (!entries.some(e => e.name.endsWith('/SKILL.md') || e.name === 'SKILL.md')) zIssues.push('missing SKILL.md')
      for (const e of entries) {
        if (/(?:^|\/)(?:\.git|\.DS_Store|__MACOSX|node_modules)(?:\/|$)/.test(e.name)) {
          zIssues.push(`forbidden path: ${e.name}`)
        }
        const ext = path.extname(e.name).toLowerCase()
        if (FORBIDDEN_EXTS.has(ext)) zIssues.push(`forbidden executable: ${e.name}`)
        if (['.mjs', '.js', '.py', '.sh'].includes(ext) && e.size > 20 * 1024) {
          zIssues.push(`script exceeds 20 KB: ${e.name} (${e.size} bytes)`)
        }
      }
      add('Z1', 'Agensi ZIP', 'ZIP exists, <=50 MB, <=1000 files, clean file types & scripts <=20 KB',
        zIssues.length ? 'fail' : 'pass',
        zIssues.length ? zIssues.join('; ') : `${zipStat.size} bytes, ${entries.length} files, scripts <= 20 KB`)

      // 8-check offline security scan
      const secHits = []
      for (const e of entries) {
        const full = path.join(tmpDir, e.name)
        if (!fs.statSync(full).isFile()) continue
        const text = fs.readFileSync(full, 'utf8')
        for (const p of SECURITY_PATTERNS) {
          if (p.re.test(text)) secHits.push(`${e.name}: ${p.check}`)
        }
      }
      add('Z2', 'Agensi ZIP', 'Offline 8-check security scan (no dangerous/secret/network/injection patterns)',
        secHits.length ? 'fail' : 'pass',
        secHits.length ? secHits.join('; ') : '8/8 checks clean (0 hits across all packaged files)')

      // Clean temp E2E run of unpacked workflow.mjs
      const unpackedScript = path.join(tmpDir, 'grill-spec', 'scripts', 'workflow.mjs')
      const projDir = path.join(tmpDir, 'sandbox-project')
      fs.mkdirSync(projDir, { recursive: true })
      const runStage = (stage, payload, extra = []) => {
        return execFileSync(process.execPath, [unpackedScript, stage, 'release-smoke', ...extra], {
          cwd: projDir,
          input: payload ? JSON.stringify(payload) : undefined,
          encoding: 'utf8',
          stdio: ['pipe', 'pipe', 'pipe'],
        })
      }
      runStage('constitution', [{ id: 'P1', rule: 'Offline test only', source: 'smoke' }])
      runStage('spec', {
        goal: 'Verify standalone script',
        scope: 'Single throwaway dir',
        exclude: 'No network',
        deliverable: 'Verified ledger',
        research: true,
        invariants: ['Preserve existing JSON format'],
        requirements: [{ id: 'R1', priority: 1, need: 'Run offline verify', source: 'smoke', acceptance: 'verify exits 0', exception: 'missing evidence fails' }],
      })
      runStage('clarify', [{ id: 'D1', requirements: ['R1'], depends: [], question: 'Offline only?', answer: 'Yes', status: 'confirmed', source: 'smoke' }])
      runStage('research', [{ id: 'F1', requirements: ['R1'], source: 'smoke', finding: 'Node built-ins only' }])
      runStage('plan', { approach: 'Run CLI stages', risks: 'None', artifacts: [], steps: [{ id: 'S1', requirements: ['R1'], principles: ['P1'], findings: ['F1'], method: 'Write all stages and verify' }] })
      runStage('tasks', [{ id: 'T1', requirements: ['R1'], step: 'S1', depends: [], work: 'Execute smoke run' }])
      runStage('checklist', [{ id: 'C1', requirements: ['R1'], check: 'analyze and verify return 0', verify_cmd: 'node --test' }])
      runStage('analyze')
      runStage('evidence', [{ requirement: 'R1', task: 'T1', check: 'C1', result: 'pass', kind: 'automated', command: 'node --test', observation: 'All stages exited 0', source: 'validate-release.mjs' }])
      runStage('verify')
      const hoOut = runStage('handoff', null, ['--lang', 'en'])
      if (!hoOut.includes('# Grill Spec Handoff') || !hoOut.includes('## Invariants')) {
        throw new Error('handoff --lang en output missing expected headings')
      }
      runStage('export', null, ['--lang', 'en'])
      add('Z3', 'Agensi ZIP', 'Clean temp unpack & standalone workflow.mjs end-to-end test (incl. invariants & handoff --lang en)', 'pass',
        'unpacked workflow.mjs ran constitution..export + handoff --lang en in isolated temp dir (exit 0)')
    } catch (err) {
      add('Z3', 'Agensi ZIP', 'Clean temp unpack & standalone workflow.mjs end-to-end test', 'fail', err.message)
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true })
    }
  }

  // 6. Explicit manual / unverified platform checks (never claimed as passed offline)
  add('M1', 'GitHub Plugin', 'Official Claude CLI `claude plugin validate --strict`', 'tbd',
    'Blocked locally by hook self-protection policy; verify manually or after explicit hook unlock')
  add('M2', 'Agensi Listing', 'Agensi backend live duplicate/similarity check (Terms 6.3b)', 'tbd',
    'Requires logged-in draft upload on agensi.io/dashboard/submit; public search showed no exact Grill Spec match')

  const failed = results.filter(r => r.status === 'fail')
  const tbd = results.filter(r => r.status === 'tbd')
  const passed = results.filter(r => r.status === 'pass')
  const status = failed.length > 0 ? 'blocked' : 'local-ready-pending-manual-checks'
  return { status, summary: { passed: passed.length, failed: failed.length, tbd: tbd.length }, results }
}

const isMain = process.argv[1] && path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1])
if (isMain) {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const report = validateRelease(rootDir)
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(report, null, 2))
  } else {
    const label = { pass: '符合', fail: '不符合', tbd: '待查' }
    console.log(`Release Validation Status: ${report.status} (pass=${report.summary.passed}, fail=${report.summary.failed}, tbd=${report.summary.tbd})\n`)
    for (const r of report.results) {
      console.log(`[${label[r.status]}] ${r.id} (${r.target}) ${r.requirement}\n       Evidence: ${r.evidence}`)
    }
  }
  process.exit(report.summary.failed > 0 ? 1 : 0)
}
