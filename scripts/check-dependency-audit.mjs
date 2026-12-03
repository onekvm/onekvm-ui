import { readFileSync } from 'node:fs'

function highSeverityFindings(path) {
  const report = JSON.parse(readFileSync(path, 'utf8'))
  if (report.error || !report.advisories || !report.metadata?.vulnerabilities) {
    throw new Error('pnpm did not return a dependency audit report')
  }

  const findings = new Map()
  for (const advisory of Object.values(report.advisories)) {
    if (advisory.severity !== 'high' && advisory.severity !== 'critical') continue
    const id = advisory.github_advisory_id || advisory.id
    for (const { version } of advisory.findings) {
      const dependency = `${advisory.module_name}@${version}`
      findings.set(`${id}:${dependency}`, `${dependency} (${id}, ${advisory.severity})`)
    }
  }
  return findings
}

const [baseReport, candidateReport] = process.argv.slice(2)
const baseline = highSeverityFindings(baseReport)
const candidate = highSeverityFindings(candidateReport)
const introduced = [...candidate].filter(([key]) => !baseline.has(key))

for (const [, finding] of introduced) console.error(`New dependency advisory: ${finding}`)
if (introduced.length) process.exitCode = 1
else console.log('No new high- or critical-severity dependency advisories.')
