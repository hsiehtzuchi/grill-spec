import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const cli = fileURLToPath(new URL('../tools/workflow.mjs', import.meta.url))
const local = fileURLToPath(new URL('../.local/', import.meta.url))
const constitution = [{ id: 'P1', rule: '限離線使用', source: 'AGENTS.md' }]
const spec = { goal: '確認排程可行性', scope: '單一舞台', exclude: '不改時長', deliverable: '缺額報告', research: false,
  requirements: [1, 2, 3].map(n => ({ id: 'R' + n, priority: n, need: '核對場地 ' + n, source: '任務卡', acceptance: '60 分鐘排四組各 20 分鐘，應缺 20 分鐘', exception: '空表回報無資料' })) }
const research = [{ id: 'F1', source: '場地規章第 2 條', finding: '場地不可延長', requirements: ['R1'] }]
const plan = { approach: '逐場計算時間差', risks: '時長單位不同', artifacts: [],
  steps: [1, 2, 3].map(n => ({ id: 'S' + n, method: '核對時長 ' + n, requirements: ['R' + n], principles: ['P1'], findings: [] })) }
const tasks = [1, 2, 3].map(n => ({ id: 'T' + n, step: 'S' + n, requirements: ['R' + n], depends: n === 2 ? ['T1'] : [], work: '檢查場地 ' + n }))
const checklist = [{ id: 'C1', requirements: ['R1', 'R2', 'R3'], check: '核對缺額' }]
const evidence = [1, 2, 3].map(n => ({ task: 'T' + n, requirement: 'R' + n, check: 'C1', result: 'pass', observation: '缺額 20 分鐘', source: '測試紀錄 ' + n }))

function fixture(t) {
  fs.mkdirSync(local, { recursive: true })
  const cwd = fs.mkdtempSync(path.join(local, 'workflow-test-'))
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }))
  function call(stage, data, status = 0, replace = false, item = 'demo') {
    const { status: actual, stdout, stderr } = spawnSync(process.execPath, [cli, stage, item, ...(replace ? ['--replace'] : [])],
      { cwd, encoding: 'utf8', input: JSON.stringify(data) ?? '' })
    assert.equal(actual, status, stage + ' ' + stdout + stderr)
    return actual === 2 ? stderr : JSON.parse(stdout)
  }
  function setup() {
    for (const [stage, data] of Object.entries({ constitution, spec, plan, tasks, checklist })) call(stage, data)
  }
  return { call, setup, cwd, dir: path.join(cwd, '.grill-spec/demo') }
}

test('研究開關與本版來源、發現、引用；條件文件和唯讀匯出', t => {
  const { call, dir } = fixture(t)
  call('constitution', constitution)
  call('spec', { ...spec, research: true })
  call('plan', plan, 2)
  assert.equal(fs.existsSync(path.join(dir, 'plan.json')), false)
  for (const field of ['source', 'finding']) call('research', [{ ...research[0], [field]: ' ' }], 2)
  call('research', research)
  call('plan', plan, 2)
  const p = structuredClone(plan)
  p.steps[0].findings = ['F1']
  p.artifacts = ['data-model', 'contracts', 'quickstart']
  call('plan', p)
  call('tasks', tasks)
  call('checklist', checklist)
  assert.deepEqual(call('analyze', null, 1).issues, p.artifacts.map(a => 'missing ' + a))
  call('data-model', [{ id: 'M1', requirements: ['R1'], entity: '場地', fields: '時長', constraints: '正整數' }])
  call('contracts', [{ id: 'A1', requirements: ['R1'], interface: '核對', input: '場次', output: '缺額', errors: '空表' }])
  call('quickstart', [{ id: 'Q1', requirements: ['R1'], setup: '準備表格', action: '送出', expected: '顯示缺額' }])
  call('analyze')
  const { output } = call('export')
  assert.notEqual(output, call('export').output)
  for (const name of ['spec', 'plan', 'tasks', ...p.artifacts]) assert.match(fs.readFileSync(path.join(output, name + '.md'), 'utf8'), /R1/)
  call('spec', { ...spec, goal: '重查', research: true }, 0, true)
  call('plan', p, 2, true)
  assert.ok(call('analyze', undefined, 1).issues.includes('stale research'))
})

test('阻擋規格預填做法，追蹤未決、孤項、重複、循環、缺漏及衝突', t => {
  const { setup, call } = fixture(t)
  setup()
  call('spec', { ...spec, method: '先做分析' }, 2, true)
  const revised = structuredClone(spec)
  revised.requirements[0].acceptance = ''
  call('spec', revised, 0, true)
  call('clarify', [{ id: 'D1', requirements: ['R1'], question: '可延長嗎', status: 'open', answer: '', source: '任務卡' }])
  call('plan', plan, 2, true)
  call('tasks', [{ ...tasks[0], depends: ['T2', 'T99'] }, tasks[1], tasks[1], { ...tasks[2], requirements: ['R99'] }], 0, true)
  const { issues } = call('analyze', null, 1)
  for (const issue of ['unresolved D1', 'missing-acceptance R1', 'cycle T1', 'duplicate tasks T2', 'orphan T1 T99', 'conflict T3 S3 R99', 'uncovered R3 tasks']) assert.ok(issues.includes(issue), issues.join(', '))
  call('evidence', evidence, 2)
})

test('逐項實證，保留無關需求與下游證據狀態', t => {
  const { setup, call } = fixture(t)
  setup()
  call('analyze')
  call('verify', null, 1)
  call('evidence', [{ ...evidence[0], task: 'T3' }], 2)
  call('evidence', [{ ...evidence[0], result: 'fail' }])
  assert.ok(call('verify', null, 1).issues.includes('fail R1/T1/C1'))
  call('evidence', evidence, 0, true)
  call('verify')
  const revised = structuredClone(spec)
  revised.requirements[0].need += '，核對單位'
  call('spec', revised, 0, true)
  call('plan', plan, 0, true)
  assert.deepEqual(call('analyze', null, 1).issues, ['stale-evidence R1/T1/C1', 'stale-evidence R2/T2/C1'])
  call('evidence', evidence.slice(0, 1), 0, true)
  assert.deepEqual(call('analyze', null, 1).issues, ['stale-evidence R2/T2/C1'])
  call('evidence', evidence.slice(1, 2), 0, true)
  call('verify')
})

test('獨立目錄、防止越界與手改檔覆蓋、內容不執行', t => {
  const { call, dir, cwd } = fixture(t)
  call('constitution', constitution, 2, false, '../bad')
  call('constitution', constitution)
  call('constitution', constitution, 2)
  call('constitution', constitution, 0, false, 'another')
  call('spec', { ...spec, goal: '$(touch injected)' })
  assert.equal(fs.existsSync(path.join(cwd, 'injected')), false)
  assert.equal(call('show', null, 0, false, 'another').spec, undefined)
  fs.symlinkSync(cwd, path.join(dir, '../alias'))
  call('constitution', constitution, 2, false, 'alias')
  const file = path.join(dir, 'spec.json')
  fs.writeFileSync(file, '{}')
  call('spec', spec, 2, true)
  assert.equal(fs.readFileSync(file, 'utf8'), '{}')
  fs.unlinkSync(file)
  fs.symlinkSync(path.join(dir, 'constitution.json'), file)
  call('spec', spec, 2, true)
  assert.equal(fs.lstatSync(file).isSymbolicLink(), true)
})

test('決策相依有循環時不寫計畫，共識改變後重驗相依結果', t => {
  const { setup, call } = fixture(t)
  setup()
  const a = { id: 'D1', requirements: ['R1'], question: '能延長場地嗎', status: 'confirmed', answer: '不能', source: '場務答覆' }
  const b = { ...a, id: 'D2', requirements: ['R3'], question: '能否借用剩餘時間', depends: ['D1'] }
  call('clarify', [{ ...a, depends: ['D2'] }, b])
  assert.match(call('plan', plan, 2, true), /cycle D1/)
  call('clarify', [a, b], 0, true)
  call('plan', plan, 0, true)
  call('evidence', evidence)
  call('clarify', [{ ...a, answer: '可申請' }, b], 0, true)
  call('plan', plan, 0, true)
  assert.ok(call('verify', null, 1).issues.includes('stale-evidence R3/T3/C1'))
})

test('共用步驟的研究改變，其他需求和下游相依任務也要重驗', t => {
  const { call } = fixture(t)
  const shared = { ...plan, steps: [
    { ...plan.steps[0], requirements: ['R1', 'R2'], findings: ['F1'] }, plan.steps[2]
  ] }
  call('constitution', constitution)
  call('spec', { ...spec, research: true })
  call('research', [{ ...research[0], finding: '上限 60 分鐘' }])
  call('plan', shared)
  call('tasks', [tasks[0], { ...tasks[1], step: 'S1', depends: [] }, { ...tasks[2], depends: ['T2'] }])
  call('checklist', checklist)
  call('evidence', evidence)
  call('verify')
  call('research', [{ ...research[0], finding: '上限 50 分鐘' }], 0, true)
  call('plan', shared, 0, true)
  const retested = evidence.map(e => ({ ...e, observation: '缺額 30 分鐘' }))
  call('evidence', retested.slice(0, 1), 0, true)
  const report = call('verify', null, 1)
  assert.deepEqual(report.issues.filter(i => i.startsWith('stale-evidence')), ['stale-evidence R2/T2/C1', 'stale-evidence R3/T3/C1'])
  call('evidence', retested.slice(1), 0, true)
  call('verify')
})

test('預填可供規劃，不能當作確認後的證據驗收', t => {
  const { setup, call } = fixture(t)
  setup()
  const pending = { id:'D1', requirements:['R1'], question:'用哪種單位', status:'proposed', answer:'分鐘', source:'可改預填' }
  call('clarify', [pending])
  call('plan', plan, 0, true)
  call('evidence', evidence)
  assert.ok(call('verify', null, 1).issues.includes('unconfirmed D1'))
  assert.equal(call('export').ok,false)
  call('clarify', [{...pending,status:'confirmed',source:'場務確認'}], 0, true)
  call('plan', plan, 0, true)
  assert.ok(call('verify', null, 1).issues.includes('stale-evidence R1/T1/C1'))
  call('evidence',evidence,0,true)
  call('verify')
})
test('殘留寫入鎖保留原檔並交代人工檢查方法', t => {
  const { setup, call, dir } = fixture(t)
  setup()
  const lock=path.join(dir,'.writing')
  fs.mkdirSync(lock)
  assert.match(call('spec',spec,2,true),/確認.*寫入.*\.writing/)
  assert.ok(fs.existsSync(lock))
})

test('支援 invariants、verify_cmd、evidence.command/kind 與 --lang en 匯出／handoff', t => {
  const { call, cwd } = fixture(t)
  call('constitution', constitution)
  call('spec', { ...spec, invariants: ['不改動既有公開介面', '保留舊 JSON 格式相容'] })
  call('plan', plan)
  call('tasks', tasks)
  call('checklist', [{ ...checklist[0], verify_cmd: 'node --test test/workflow.test.mjs' }])
  call('evidence', evidence.map(e => ({ ...e, command: 'node --test test/workflow.test.mjs', kind: 'automated' })))
  call('verify')
  const exp = spawnSync(process.execPath, [cli, 'export', 'demo', '--lang', 'en'], { cwd, encoding: 'utf8' })
  assert.equal(exp.status, 0, exp.stderr)
  const { output } = JSON.parse(exp.stdout)
  const specMd = fs.readFileSync(path.join(output, 'spec.md'), 'utf8')
  assert.match(specMd, /^# Spec · demo/m)
  assert.match(specMd, /\*\*Invariants\*\*/)
  assert.match(fs.readFileSync(path.join(output, 'verify.md'), 'utf8'), /All verification evidence passed/)
  const ho = spawnSync(process.execPath, [cli, 'handoff', 'demo', '--lang', 'en'], { cwd, encoding: 'utf8' })
  assert.equal(ho.status, 0, ho.stderr)
  assert.match(ho.stdout, /^# Grill Spec Handoff · demo/m)
  assert.match(ho.stdout, /## Invariants/)
  assert.match(ho.stdout, /cmd: `node --test test\/workflow\.test\.mjs`/)
  assert.match(ho.stdout, /- Verified\./)
  // Invalid invariants and unsupported language must exit 2
  call('spec', { ...spec, invariants: [123] }, 2, true)
  const badLang = spawnSync(process.execPath, [cli, 'handoff', 'demo', '--lang', 'jp'], { cwd, encoding: 'utf8' })
  assert.equal(badLang.status, 2)
})
