import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { SystemProcess } from '../src/api/client.ts'
import { processKey, processTreeRows } from '../src/lib/process-tree.ts'

function processRow(pid: number, parent_pid: number, name: string): SystemProcess {
  return { pid, parent_pid, name, start_time: String(pid), memory_bytes: 0, protection: null }
}

const shell = processRow(3, 2, 'sh')
const processes = [
  processRow(1, 0, 'systemd'),
  processRow(2, 1, 'dropbear'),
  shell,
  processRow(4, 3, 'grep'),
  processRow(5, 3, 'head'),
  processRow(6, 1, 'oled'),
]

test('the full process tree opens with siblings at the same depth', () => {
  const rows = processTreeRows(processes, '', new Set())
  assert.deepEqual(rows.map(row => [row.process.name, row.depth, row.expanded]), [
    ['systemd', 0, true],
    ['dropbear', 1, true],
    ['sh', 2, true],
    ['grep', 3, false],
    ['head', 3, false],
    ['oled', 1, false],
  ])
})

test('search reveals a folded path without changing the fold or inheriting it on PID reuse', () => {
  const collapsed = new Set([processKey(shell)])
  const names = (query: string) => processTreeRows(processes, query, collapsed).map(row => row.process.name)
  assert.deepEqual(names('grep'), ['systemd', 'dropbear', 'sh', 'grep'])
  assert.deepEqual(names(''), ['systemd', 'dropbear', 'sh', 'oled'])

  const replacement = { ...shell, start_time: '7' }
  const rows = processTreeRows([replacement, processRow(8, shell.pid, 'head')], '', collapsed)
  assert.equal(rows[0]?.expanded, true)
  assert.equal(rows[1]?.depth, 1)
})
