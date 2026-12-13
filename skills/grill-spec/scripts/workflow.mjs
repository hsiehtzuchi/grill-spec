#!/usr/bin/env node
// Offline record keeper. No command execution, URL fetching, or project crawling.
import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'

const artifacts = ['data-model', 'contracts', 'quickstart']
const stages = ['constitution', 'spec', 'clarify', 'research', 'plan', ...artifacts, 'tasks', 'checklist', 'evidence']
const reads = ['show', 'analyze', 'verify', 'export', 'handoff']
const help = `node tools/workflow.mjs <stage> <item-id> [--replace] [--lang en|zh]
Write stages read JSON from stdin (see references/workflow.md)
${stages.join(' ')}
${reads.join(' ')}`
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fail = message => { throw new Error(message) }
const nonempty = value => typeof value === 'string' && value.trim().length > 0
const list = Array.isArray
const ids = value => list(value) && value.every(nonempty)
const oneOf = (...options) => value => options.includes(value)
const row = (key, fields) => ({ id: id => nonempty(id) && new RegExp('^' + key + '[0-9]+$').test(id), ...fields })
const linked = { requirements: ids }
const records = {
  constitution: row('P', { rule: nonempty, source: nonempty }),
  requirements: row('R', { priority: n => Number.isSafeInteger(n) && n > 0, need: nonempty, source: nonempty, acceptance: v => typeof v === 'string', exception: nonempty }),
  clarify: row('D', { ...linked, depends: a => a === undefined || ids(a), question: nonempty, status: oneOf('open', 'unknown', 'confirmed', 'proposed', 'rule'), answer: v => typeof v === 'string', source: nonempty }),
  research: row('F', { ...linked, source: nonempty, finding: nonempty }),
  steps: row('S', { ...linked, method: nonempty, principles: ids, findings: ids }),
  'data-model': row('M', { ...linked, entity: nonempty, fields: nonempty, constraints: nonempty }),
  contracts: row('A', { ...linked, interface: nonempty, input: nonempty, output: nonempty, errors: nonempty }),
  quickstart: row('Q', { ...linked, setup: nonempty, action: nonempty, expected: nonempty }),
  tasks: row('T', { ...linked, step: nonempty, depends: ids, work: nonempty }),
  checklist: row('C', { ...linked, check: nonempty, verify_cmd: v => v === undefined || nonempty(v) }),
  evidence: { requirement: nonempty, task: nonempty, check: nonempty, result: oneOf('pass', 'fail', 'blocked'), observation: nonempty, source: nonempty, command: v => v === undefined || nonempty(v), kind: v => v === undefined || oneOf('automated', 'manual')(v) }
}

function validate(stage, value) {
  function shape(v, fields) {
    if (!v || typeof v !== 'object' || list(v)) fail(stage + ' 需要物件')
    for (const k of Object.keys(v)) if (!Object.hasOwn(fields, k)) fail(stage + ' 未定義欄位 ' + k)
    for (const [k, test] of Object.entries(fields)) if (!test(v[k])) fail(stage + ' 缺少或無效的 ' + k)
  }
  function rows(name, entries) {
    if (!list(entries) || (!entries.length && name !== 'clarify')) fail(name + ' 需要非空陣列')
    for (const v of entries) shape(v, records[name])
  }
  if (stage === 'spec') {
    shape(value, { goal: nonempty, scope: nonempty, exclude: nonempty, deliverable: nonempty, research: oneOf(true, false), invariants: a => a === undefined || ids(a), requirements: list })
    rows('requirements', value.requirements)
  } else if (stage === 'plan') {
    shape(value, { approach: nonempty, risks: nonempty, artifacts: a => ids(a) && a.every(oneOf(...artifacts)), steps: list })
    rows('steps', value.steps)
  } else rows(stage, value)
}

function directory(parent, name, create) {
  const dir = path.join(parent, name)
  if (create && !fs.lstatSync(dir, { throwIfNoEntry: false })) fs.mkdirSync(dir, { mode: 0o700 })
  if (!fs.lstatSync(dir).isDirectory() || fs.realpathSync(dir) !== dir) fail('拒絕捷徑或路徑別名 ' + dir)
  return dir
}

function load(dir, item) {
  const docs = {}
  for (const stage of stages) {
    const file = path.join(dir, stage + '.json')
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!stat) continue
    if (!stat.isFile() || stat.nlink !== 1) fail('拒絕捷徑或共用檔案 ' + file)
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW)
    let text
    try { text = fs.readFileSync(fd, 'utf8') } finally { fs.closeSync(fd) }
    const { data, basis } = JSON.parse(text)
    if (text !== encode(item, stage, data, basis)) fail('保留手改或非工具檔案 ' + file)
    validate(stage, data)
    docs[stage] = { data, basis }
  }
  return docs
}

function encode(item, stage, data, basis) {
  const body = { format: 'grill-spec/1', item, stage, data, basis }
  return JSON.stringify({ ...body, checksum: digest(body) }, null, 2) + '\n'
}

function save(dir, item, stage, doc, exists) {
  const file = path.join(dir, stage + '.json')
  const text = encode(item, stage, doc.data, doc.basis)
  if (!exists) return fs.writeFileSync(file, text, { flag: 'wx', mode: 0o600 })
  const temp = path.join(dir, randomUUID())
  fs.writeFileSync(temp, text, { flag: 'wx', mode: 0o600 })
  try { fs.renameSync(temp, file) } finally { fs.rmSync(temp, { force: true }) }
}

const key = e => [e.requirement, e.task, e.check].join('/')
const entries = docs => Object.fromEntries(Object.entries(docs).map(([name, doc]) => [name, doc.data]))
const researchBasis = d => digest([d.constitution, d.spec, d.clarify ?? []])
const planBasis = d => digest([researchBasis(d), d.spec?.research ? d.research : null])
const active = d => ['constitution', 'spec', 'clarify', ...(d.spec?.research ? ['research'] : []),
  'plan', ...(d.plan?.artifacts ?? []), 'tasks', 'checklist', 'evidence']

// Include indirect prerequisites, but keep independent requirements' results valid.
function proofBasis(d, e) {
  const required = new Set([e.requirement])
  const todo = new Set([e.task])
  const tasks = new Map(d.tasks?.map(t => [t.id, t]))
  for (const id of todo) {
    const t = tasks.get(id)
    t?.depends.forEach(dep => todo.add(dep))
    t?.requirements.forEach(r => required.add(r))
  }
  const touches = row => row.requirements.some(r => required.has(r))
  const decisions = new Map(d.clarify?.map(q => [q.id, q]))
  const related = new Set((d.clarify ?? []).filter(touches).map(q => q.id))
  for (const id of related) decisions.get(id)?.depends?.forEach(dep => related.add(dep))
  const { requirements = [], ...spec } = d.spec ?? {}
  const { steps = [], ...plan } = d.plan ?? {}
  const relatedSteps = steps.filter(touches)
  // A shared step can cite a finding tagged only to another requirement.
  const cited = new Set(relatedSteps.flatMap(step => step.findings))
  return digest([d.constitution, spec, requirements.filter(r => required.has(r.id)), [...related].map(id => decisions.get(id)),
    spec.research && d.research?.filter(f => touches(f) || cited.has(f.id)), plan, relatedSteps,
    plan.artifacts?.map(a => d[a]?.filter(touches)), [...todo].map(id => tasks.get(id)),
    d.checklist?.find(c => c.id === e.check)])
}

function analyze(docs, verify = false, planning = false) {
  const d = entries(docs)
  const issues = []
  const add = (code, ...details) => issues.push([code, ...details].join(' '))
  const byId = new Map()
  const groups = { ...d, spec: d.spec?.requirements, plan: d.plan?.steps }
  const missing = (id, prefix) => !id.startsWith(prefix) || !byId.has(id)
  const duplicates = (where, values) => {
    const seen = new Set()
    for (const id of values) {
      if (seen.has(id)) add('duplicate', where, id)
      seen.add(id)
    }
  }
  for (const stage of active(d)) {
    if (planning && stage === 'tasks') break
    if (planning && artifacts.includes(stage)) continue
    const rows = groups[stage]
    if (!rows) {
      if (!['clarify', 'evidence'].includes(stage)) add('missing', stage)
      continue
    }
    duplicates(stage, rows.map(x => x.id ?? key(x)))
    for (const x of rows) {
      if (x.id) byId.set(x.id, x)
      if (x.requirements && !x.requirements.length) add('orphan', x.id)
      for (const [k, a] of Object.entries(x)) if (list(a)) duplicates(x.id + '.' + k, a)
    }
  }
  for (const x of byId.values()) {
    for (const [field, prefix] of [['requirements', 'R'], ['principles', 'P'], ['findings', 'F'], ['depends', x.id.startsWith('D') ? 'D' : 'T']]) {
      for (const id of x[field] ?? []) if (missing(id, prefix)) add('orphan', x.id, id)
    }
  }
  const requirements = groups.spec ?? []
  const steps = groups.plan ?? []
  const tasks = planning ? [] : d.tasks ?? []
  const checks = d.checklist ?? []
  for (const r of requirements) {
    if (!nonempty(r.acceptance)) add('missing-acceptance', r.id)
    for (const stage of planning ? ['plan'] : ['plan', 'tasks', 'checklist']) {
      if (!groups[stage]?.some(x => x.requirements.includes(r.id))) add('uncovered', r.id, stage)
    }
  }
  for (const q of d.clarify ?? []) {
    if (verify && q.status === 'proposed') add('unconfirmed', q.id)
    if (['unknown', 'open'].includes(q.status) || !nonempty(q.answer)) add('unresolved', q.id)
  }
  if (d.spec?.research && d.research && docs.research.basis !== researchBasis(d)) add('stale', 'research')
  if (d.plan && docs.plan.basis !== planBasis(d)) add('stale', 'plan')
  duplicates('artifacts', d.plan?.artifacts ?? [])
  for (const p of d.constitution ?? []) if (!steps.some(s => s.principles.includes(p.id))) add('uncovered', p.id, 'plan')
  if (d.spec?.research) for (const f of d.research ?? []) {
    for (const r of f.requirements) {
      if (!steps.some(s => s.requirements.includes(r) && s.findings.includes(f.id))) add('uncovered', f.id, r)
    }
  }
  for (const s of steps) {
    if (!planning) for (const r of s.requirements) {
      if (!tasks.some(t => t.step === s.id && t.requirements.includes(r))) add('uncovered', s.id, r)
    }
    for (const id of s.findings) {
      if (!missing(id, 'F') && !byId.get(id).requirements.some(r => s.requirements.includes(r))) add('conflict', s.id, id)
    }
  }
  const visiting = new Set(), visited = new Set()
  function walk(id, prefix) {
    if (missing(id, prefix) || visited.has(id)) return
    if (visiting.has(id)) return add('cycle', id)
    visiting.add(id)
    byId.get(id).depends?.forEach(dep => walk(dep, prefix))
    visiting.delete(id)
    visited.add(id)
  }
  for (const q of d.clarify ?? []) walk(q.id, 'D')
  for (const t of tasks) {
    if (missing(t.step, 'S')) add('orphan', t.id, t.step)
    else for (const r of t.requirements) if (!byId.get(t.step).requirements.includes(r)) add('conflict', t.id, t.step, r)
    walk(t.id, 'T')
  }
  const structural = issues.length
  const passed = new Set()
  for (const e of planning ? [] : d.evidence ?? []) {
    const k = key(e)
    if (missing(e.requirement, 'R') || missing(e.task, 'T') || missing(e.check, 'C') ||
        ![e.task, e.check].every(id => byId.get(id).requirements.includes(e.requirement))) add('orphan-evidence', k)
    else if (docs.evidence.basis?.[k] !== proofBasis(d, e)) add('stale-evidence', k)
    else if (e.result !== 'pass') add(e.result, k)
    else {
      passed.add(e.requirement + '/' + e.task)
      passed.add(e.requirement + '/' + e.check)
    }
  }
  if (verify) for (const x of [...tasks, ...checks]) {
    for (const r of x.requirements) if (!passed.has(r + '/' + x.id)) add('missing-evidence', r, x.id)
  }
  return { ok: !issues.length, issues, structural }
}

function matches(d, e) {
  return d.tasks.some(t => t.id === e.task && t.requirements.includes(e.requirement)) &&
    d.checklist.some(c => c.id === e.check && c.requirements.includes(e.requirement))
}

function prepare(docs, stage, data, replace) {
  const d = entries(docs)
  if (d[stage] && !replace && stage !== 'evidence') fail('已有 ' + stage + '，先 show 核對再用 --replace')
  if (stage !== 'constitution' && !d.constitution) fail('請先記錄既有原則 constitution')
  if (!['constitution', 'spec'].includes(stage) && !d.spec) fail('請先寫 spec')
  if (stage === 'research') {
    if (!d.spec.research) fail('規格未開啟研究')
    return { data, basis: researchBasis(d) }
  }
  if (stage === 'plan') {
    if (d.spec.research && (!d.research || docs.research.basis !== researchBasis(d))) fail('請先完成本版 research 的來源和發現')
    const doc = { data, basis: planBasis(d) }
    const report = analyze({ ...docs, plan: doc }, false, true)
    if (!report.ok) fail(report.issues.join(', '))
    return doc
  }
  if (artifacts.includes(stage) && !d.plan?.artifacts.includes(stage)) fail('計畫未要求 ' + stage)
  if (['tasks', 'checklist'].includes(stage) && !d.plan) fail('請先寫 plan')
  if (stage !== 'evidence') return { data, basis: null }

  // Only stamp newly submitted observations. Never refresh an old proof implicitly.
  const report = analyze(docs)
  if (report.structural) fail(report.issues.slice(0, report.structural).join(', '))
  const facts = new Map((d.evidence ?? []).map(e => [key(e), e]))
  const basis = { ...docs.evidence?.basis }
  if (replace) for (const [k, e] of facts) {
    if (matches(d, e)) continue
    facts.delete(k)
    delete basis[k]
  }
  const incoming = new Set()
  for (const e of data) {
    const k = key(e)
    if (incoming.has(k) || (facts.has(k) && !replace)) fail('duplicate ' + k)
    incoming.add(k)
    if (!matches(d, e)) fail('orphan-evidence ' + k)
    facts.set(k, e)
    basis[k] = proofBasis(d, e)
  }
  return { data: [...facts.values()], basis }
}

const labelsZh = {
  constitution: '專案原則', spec: '需求規格', clarify: '決策與釐清', research: '研究', plan: '技術計畫',
  'data-model': '資料模型', contracts: '介面契約', quickstart: '快速驗證', tasks: '任務', checklist: '檢查清單',
  evidence: '驗收證據', rule: '原則', goal: '目標', scope: '範圍', exclude: '不做事項', deliverable: '交付物',
  invariants: '不變量', requirements: '需求', priority: '優先順序', need: '需求內容', source: '來源',
  acceptance: '驗收', exception: '例外', question: '問題', status: '狀態', answer: '決定', finding: '發現',
  approach: '技術方案', risks: '風險', artifacts: '配套文件', steps: '步驟', method: '做法', principles: '適用原則',
  findings: '引用研究', entity: '資料項目', fields: '欄位', constraints: '限制', interface: '介面', input: '輸入',
  output: '輸出', errors: '錯誤', setup: '準備', action: '操作', expected: '預期', step: '步驟', depends: '相依項目',
  work: '工作', check: '檢查', verify_cmd: '驗證指令', requirement: '需求', task: '任務', result: '結果',
  observation: '觀察', command: '執行指令', kind: '驗證類型'
}
const enOverrides = { constitution: 'Principles', spec: 'Spec', clarify: 'Decisions', exclude: 'Non-goals', exception: 'Edge case', answer: 'Decision' }
const lbl = (lang, k) => lang === 'en' ? (enOverrides[k] ?? k.replace(/[-_]/g, ' ').replace(/^\w/, c => c.toUpperCase())) : labelsZh[k]
const states = {
  zh: { open: '🟠 待確認', unknown: '待查', proposed: '🔵 預填可改', confirmed: '🟢 已確認', rule: '⚪ 專案規定', pass: '通過', fail: '未通過', blocked: '受阻', automated: '自動', manual: '人工' },
  en: { open: '🟠 Open', unknown: 'TBD', proposed: '🔵 Prefill', confirmed: '🟢 Confirmed', rule: '⚪ Rule', pass: 'Pass', fail: 'Fail', blocked: 'Blocked', automated: 'Auto', manual: 'Manual' }
}
const escape = s => String(s).replace(/[\\`*_{}[\]()<>#!|~&]/g, '\\$&').replace(/[\r\n]+/g, ' ')
function markdown(item, stage, data, lang = 'zh') {
  const S = states[lang], en = lang === 'en', sep = en ? ', ' : '、'
  const lines = ['# ' + lbl(lang, stage) + ' · ' + item, '']
  const fields = v => {
    for (let [k, val] of Object.entries(v)) {
      if (k === 'id' || val === undefined) continue
      if (k === 'status' || k === 'result' || k === 'kind') val = S[val]
      if (list(val)) val = val.join(sep) || (en ? 'None' : '無')
      if (typeof val === 'boolean') val = en ? (val ? 'ON' : 'OFF') : (val ? '開啟' : '關閉')
      lines.push('- **' + lbl(lang, k) + '** ' + escape(val || (val === 0 ? '0' : (en ? 'TBD' : '待補'))))
    }
  }
  const { requirements, steps, ...meta } = list(data) ? {} : data
  fields(meta)
  for (const x of requirements ?? steps ?? data) {
    lines.push('', '## ' + escape(x.id ?? key(x)), '')
    fields(x)
  }
  if (stage === 'clarify' && !data.length) lines.push(en ? 'None.' : '目前無需釐清。')
  return lines.join('\n') + '\n'
}

function handoff(item, docs, lang = 'zh') {
  const d = entries(docs), r = analyze(docs, true), en = lang === 'en', S = states[lang]
  const out = ['# ' + (en ? 'Grill Spec Handoff' : 'Grill Spec 交接包') + ' · ' + item, '']
  if (d.spec) {
    for (const k of ['goal', 'scope', 'exclude', 'deliverable']) out.push(`- **${lbl(lang, k)}**: ${escape(d.spec[k])}`)
    if (d.spec.invariants?.length) out.push('', '## ' + lbl(lang, 'invariants'), ...d.spec.invariants.map(x => '- ' + escape(x)))
  }
  if (d.clarify?.length) out.push('', '## ' + lbl(lang, 'clarify'), ...d.clarify.map(q => `- ${q.id} [${S[q.status]}] ${escape(q.question)} -> ${escape(q.answer || (en ? 'TBD' : '待定'))}`))
  if (d.tasks?.length) out.push('', '## ' + lbl(lang, 'tasks'), ...d.tasks.map(t => `- ${t.id} (${t.requirements.join(',')}): ${escape(t.work)}`))
  if (d.checklist?.length) out.push('', '## ' + lbl(lang, 'checklist'), ...d.checklist.map(c => `- ${c.id} (${c.requirements.join(',')}): ${escape(c.check)}${c.verify_cmd ? ' | cmd: `' + c.verify_cmd.replace(/`/g, '') + '`' : ''}`))
  out.push('', '## ' + (en ? 'Status' : '驗收狀態'), r.ok ? (en ? '- Verified.' : '- 逐項證據齊全。') : r.issues.map(i => '- ' + escape(i)).join('\n'))
  return out.join('\n') + '\n'
}

function run([stage, item, ...rest]) {
  if (!stage || stage === '--help') return help
  const write = stages.includes(stage)
  let replace = false, lang = 'zh'
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--replace' && write && !replace) replace = true
    else if (rest[i] === '--lang' && ['export', 'handoff'].includes(stage) && ['en', 'zh'].includes(rest[i + 1])) lang = rest[++i]
    else fail(help)
  }
  if ((!write && !reads.includes(stage)) || !item || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(item)) fail(help)
  const root = fs.realpathSync('.')
  const data = write ? JSON.parse(fs.readFileSync(0, 'utf8')) : null
  if (write) validate(stage, data)
  const base = directory(root, '.grill-spec', stage === 'constitution')
  const dir = directory(base, item, stage === 'constitution')
  const lock = path.join(dir, '.writing')
  if (write) {
    try { fs.mkdirSync(lock, { mode: 0o700 }) }
    catch (error) {
      if (error.code !== 'EEXIST') throw error
      fail('請先確認同一項目沒有程序正在寫入，再檢查 ' + lock + '。僅在確認為殘留的空目錄後才可移除。')
    }
  }
  try {
    const docs = load(dir, item)
    const d = entries(docs)
    if (stage === 'show') return d
    if (stage === 'handoff') return handoff(item, docs, lang)
    if (stage === 'export') {
      const output = fs.mkdtempSync(path.join(dir, 'export-'))
      for (const name of active(d)) if (d[name]) {
        fs.writeFileSync(path.join(output, name + '.md'), markdown(item, name, d[name], lang), { flag: 'wx', mode: 0o600 })
      }
      const report = analyze(docs, true)
      const heading = lang === 'en' ? '# Verification Analysis\n\n' : '# 驗收分析\n\n'
      const okMsg = lang === 'en' ? 'All verification evidence passed' : '逐項證據齊全'
      fs.writeFileSync(path.join(output, 'verify.md'), heading + (report.ok ? okMsg : report.issues.map(i => '- ' + escape(i)).join('\n')) + '\n', { flag: 'wx', mode: 0o600 })
      return { output, ...report }
    }
    if (!write) {
      const report = analyze(docs, stage === 'verify')
      if (!report.ok) process.exitCode = 1
      return report
    }
    const doc = prepare(docs, stage, data, replace)
    save(dir, item, stage, doc, !!docs[stage])
    return { item, stage, saved: true }
  } finally {
    if (write) fs.rmdirSync(lock)
  }
}

try {
  const result = run(process.argv.slice(2))
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error instanceof SyntaxError ? '無法解析 JSON，請檢查輸入與現有檔案。' : error.message)
  process.exitCode = 2
}
