// 3.7.0 P0/T3 文案守卫（源码扫描，仿 client-move-honesty 风格）。
//
// 背景：「血统/血缘」曾并存（详情卡片标题用「血统」，其余 14+ 处可见文案与代码
// 命名全用「血缘」）；英文文案统一为 Lineage 后，同义异写（Bloodline）仍会随
// 复制粘贴复发。「纯净视图」开关早在 0.1.3 移除，但空白视图空态文案还指向
// 这个不存在的功能。两类都是会随复制粘贴复发的失效文案。
//
// 另立一条仓库纪律（3.6.2 排障教训）：esbuild 把非 ASCII 转义成**大写** \uXXXX，
// 用中文直接 grep 出厂 bundle 永远 0 命中——英文文案是 ASCII，本文件仍锁住关键
// 串在 lib/ 中的出厂形态，防止「改了 src 忘重建 bundle」这类 check:dist 覆盖不到
// 的出厂盲区。
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const SRC_CLIENT = readFileSync(join(import.meta.dirname, '../src/client/index.jsx'), 'utf8')
const SRC_HOST = readFileSync(join(import.meta.dirname, '../src/index.js'), 'utf8')
const README = readFileSync(join(import.meta.dirname, '../README.md'), 'utf8')

// 「纯净视图」只允许出现在解释历史的注释行（// 或 * 开头段）；任何渲染串里出现即失败。
const BARE_RE = /^[ \t]*(\/\/|\*|\/\*)/

test('"Bloodline" is gone from every user-visible string and code comment (canonical term = Lineage)', () => {
  assert.ok(!SRC_CLIENT.includes('Bloodline'), 'src/client/index.jsx must not use "Bloodline"')
  assert.ok(!SRC_HOST.includes('Bloodline'), 'src/index.js must not use "Bloodline"')
  assert.ok(!README.includes('Bloodline'), 'README.md must not use "Bloodline"')
  // 基准词必须还在（防有人反向删错）
  assert.ok(SRC_CLIENT.includes('>Lineage</div>'), '详情卡片小节标题应为 Lineage')
})

test('T2 并轨：侧栏/拖拽 toast 按字数定时，排队移动通知只走 dsmNotify 唯一出口', () => {
  assert.match(SRC_CLIENT, /const paintToast = \(msg, kind\)[\s\S]{0,900}toastDurationFor\(msg, kind\)/, '侧栏 toast 必须按字数定时')
  assert.match(SRC_CLIENT, /dsmNotifySink = paintToast/, '侧栏须注册为通知 sink')
  assert.match(SRC_CLIENT, /noticeToastPlan\(r && r\.moveNotices[\s\S]{0,700}dsmNotify\(plan\.text/, 'moveNotices 只能经 dsmNotify 唯一出口投递')
  assert.match(SRC_CLIENT, /setTimeout\(\(\) => el\.remove\(\), toastDurationFor\(message\)\)/, '拖拽 toast 同样并轨')
})

test('「纯净视图」不再出现在任何渲染文案里（该开关 0.1.3 已移除）', () => {
  for (const line of SRC_CLIENT.split('\n')) {
    if (!line.includes('纯净视图')) continue
    assert.ok(BARE_RE.test(line), '「纯净视图」只允许存在于注释行：' + line.trim().slice(0, 100))
  }
})

// 出厂形态校验（非 ASCII 转义为大写 \uXXXX；英文文案是 ASCII，esc 对它是恒等变换）
// ——若 lib/ 不存在（首次 clone 未构建）则跳过。
const esc = (s) => [...s].map((c) => c.codePointAt(0) > 127 ? '\\u' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0') : c).join('')

test('star-menu copy is shipped: every lib/ form is findable', () => {
  let lib
  try { lib = readFileSync(join(import.meta.dirname, '../lib/client.js'), 'utf8') } catch { return }
  for (const copy of ['Star session', 'Starred', 'Unstarred', 'Failed to star']) {
    assert.ok(lib.includes(esc(copy)), 'lib/client.js is missing the shipped copy "' + copy + '" — edit src then npm run build')
  }
})

test('prebuilt bundle matches the copy change: 0 hits for "Bloodline", Lineage present', () => {
  let lib
  try { lib = readFileSync(join(import.meta.dirname, '../lib/client.js'), 'utf8') } catch { return }
  assert.ok(!lib.includes(esc('Bloodline')), 'lib/client.js still contains "Bloodline" — edit src then npm run build')
  assert.ok(lib.includes(esc('the sidebar hides them automatically')), 'the new empty-state copy is not in the build — rebuild lib/ and retry')
  assert.ok(lib.includes(esc('Lineage (folded)')), 'Lineage must exist in the shipped bundle (detail-card section title / grouping option)')
})
