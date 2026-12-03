import type { SystemProcess } from '@/api/client'

export interface ProcessRow {
  process: SystemProcess
  depth: number
  hasChildren: boolean
  expanded: boolean
}

export function processKey(process: SystemProcess) {
  return `${process.pid}:${process.start_time}`
}

export function matchesProcess(process: SystemProcess, query: string) {
  return process.name.toLowerCase().includes(query) || String(process.pid).includes(query)
}

export function processTreeRows(
  processes: SystemProcess[],
  query: string,
  expanded: ReadonlyMap<string, boolean>,
): ProcessRow[] {
  const byPid = new Map(processes.map(process => [process.pid, process]))
  const parents = new Map<number, SystemProcess>()
  const children = new Map<number, SystemProcess[]>()
  const roots: SystemProcess[] = []
  for (const process of processes) {
    const parent = byPid.get(process.parent_pid ?? 0)
    const parentStart = Number(parent?.start_time)
    const start = Number(process.start_time)
    // A parent that started later belongs to a recycled PID. PID order
    // also prevents cycles when two processes started in the same tick.
    if (parent && (parentStart < start || (parentStart === start && parent.pid < process.pid))) {
      parents.set(process.pid, parent)
      const siblings = children.get(parent.pid) ?? []
      siblings.push(process)
      children.set(parent.pid, siblings)
    } else {
      roots.push(process)
    }
  }

  const included = new Set<number>()
  if (query) {
    for (const process of processes) {
      if (!matchesProcess(process, query)) continue
      let ancestor: SystemProcess | undefined = process
      while (ancestor && !included.has(ancestor.pid)) {
        included.add(ancestor.pid)
        ancestor = parents.get(ancestor.pid)
      }
    }
  }

  const rows: ProcessRow[] = []
  const stack = roots.slice().reverse().map(process => ({ process, depth: 0 }))
  while (stack.length) {
    const { process, depth } = stack.pop()!
    if (query && !included.has(process.pid)) continue
    const descendants = children.get(process.pid) ?? []
    const hasChildren = query ? descendants.some(child => included.has(child.pid)) : descendants.length > 0
    const isExpanded = hasChildren && (query !== '' || (expanded.get(processKey(process)) ?? depth === 0))
    rows.push({ process, depth, hasChildren, expanded: isExpanded })
    if (isExpanded) {
      for (let index = descendants.length - 1; index >= 0; index--) {
        stack.push({ process: descendants[index]!, depth: depth + 1 })
      }
    }
  }
  return rows
}
