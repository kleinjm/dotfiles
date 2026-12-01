import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

type Pr = { number: number; url: string; status: string }

type Line = { branch: string; repo: string; prs: Pr[] }

const issue = atom({ plugin: 'dev-context', key: 'issue' } as const, null)

const URL_ISSUE = /github\.com\/[^/\s]+\/[^/\s]+\/issues\/(\d+)/i
const BARE_ISSUE = /(?:^|[\s([])#(\d+)\b/
const WORD_ISSUE = /\bissues?\s+#?(\d+)\b/i
const SWITCH =
  /\b(?:now\s+(?:working\s+)?on|switch(?:ing)?\s+to|mov(?:e|ing)\s+(?:on\s+)?to|pivot(?:ing)?\s+to|next\s+up|let'?s\s+(?:do|work\s+on))\b/i

function found(text: string): number | null {
  for (const pattern of [URL_ISSUE, WORD_ISSUE, BARE_ISSUE]) {
    const hit = pattern.exec(text)

    if (hit?.[1] !== undefined) {
      return Number(hit[1])
    }
  }

  return null
}

const line = atom({ plugin: 'dev-context', key: 'line' } as const, null)

type GhPr = {
  number: number
  url: string
  state: string
  isDraft: boolean
  mergeStateStatus: string
  reviewDecision: string | null
  autoMergeRequest: unknown
}

function statusOf(pr: GhPr): string {
  if (pr.state === 'MERGED') return 'Merged'
  if (pr.state === 'CLOSED') return 'Closed'
  if (pr.isDraft) return 'Draft'
  if (pr.autoMergeRequest !== null) return 'Queued'
  if (pr.mergeStateStatus === 'DIRTY') return 'Conflicts'
  if (pr.mergeStateStatus === 'BEHIND') return 'Behind'
  if (pr.reviewDecision === 'CHANGES_REQUESTED') return 'Changes requested'
  if (pr.mergeStateStatus === 'UNSTABLE') return 'Checks failing'
  if (pr.mergeStateStatus === 'BLOCKED') return 'Blocked'
  if (pr.reviewDecision === 'APPROVED') return 'Approved'
  if (pr.mergeStateStatus === 'CLEAN') return 'Ready'

  return 'Open'
}

const QUERY = `query($o:String!,$p:String!,$n:Int!){
  repository(owner:$o,name:$p){
    issue(number:$n){
      closedByPullRequestsReferences(first:20,includeClosedPrs:true){
        nodes{ number url state isDraft mergeStateStatus reviewDecision
          autoMergeRequest{ enabledAt } }
      }
    }
  }
}`

async function refresh($: any): Promise<string> {
  const at = await read($, issue)

  if (at === null) {
    await update($, line, () => null)

    return 'no issue tracked'
  }

  const cwd = await $.session.cwd()
  const git = await $.process.run(['git', 'branch', '--show-current'], { cwd })
  const branch = git.exitCode === 0 ? git.stdout.trim() : ''
  const named = await $.process.run(
    ['gh', 'repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner'],
    { cwd },
  )
  const repo = named.exitCode === 0 ? named.stdout.trim() : ''
  const [owner, name] = repo.split('/')

  if (branch === '') {
    await update($, line, () => null)

    return 'git: no branch here'
  }

  if (owner === undefined || name === undefined) {
    await update($, line, () => null)

    return `gh repo view failed: ${named.stderr.trim().split('\n')[0] ?? ''}`
  }

  const path =
    '.data.repository.issue.closedByPullRequestsReferences.nodes'
  const linked = await $.process.run(
    ['gh', 'api', 'graphql', '-f', `query=${QUERY}`, '-F', `o=${owner}`,
      '-F', `p=${name}`, '-F', `n=${at}`, '-q', path],
    { cwd },
  )

  let prs: Pr[] = []
  let note = ''

  if (linked.exitCode === 0) {
    try {
      prs = (JSON.parse(linked.stdout) as GhPr[]).map(pr => ({
        number: pr.number,
        url: pr.url,
        status: statusOf(pr),
      }))
      note = `${prs.length} linked PR${prs.length === 1 ? '' : 's'}`
    } catch {
      note = 'gh returned something unreadable'
    }
  } else {
    note = `gh api failed: ${linked.stderr.trim().split('\n')[0] ?? ''}`
  }

  await update($, line, () => ({ branch, repo, prs }))
  await $.ui.invalidate('ui.render')

  return `${repo} on ${branch}, ${note}`
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'issue',
      description: 'Track a GitHub issue in the band, or clear it',
    })
    void refresh($)

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const seen = found(e.text)

    if (seen !== null) {
      const at = await read($, issue)

      if (at === null || SWITCH.test(e.text)) {
        await update($, issue, () => seen)
      }
    }

    return next(e)
  })

  on('command.run', { command: 'issue' }, async ($, e) => {
    const typed = /^\s*#?(\d+)\s*$/.exec(e.args ?? '')
    const asked = typed?.[1] !== undefined ? Number(typed[1]) : found(e.args ?? '')

    if (asked === null) {
      await update($, issue, () => null)
      void refresh($)

      return { text: 'Issue cleared.' }
    }

    await update($, issue, () => asked)
    const said = await refresh($)

    return { text: `Tracking issue #${asked} — ${said}` }
  })

  on('turn.complete', async ($, e, next) => {
    void refresh($)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const { Box, Link, Text } = $.ui.resolve(e)
    const now = await read($, line)

    if (now === null) {
      return next(e)
    }

    const at = await read($, issue)

    if (at === null) {
      return next(e)
    }

    const issueHref = `https://github.com/${now.repo}/issues/${at}`

    return (
      <Box>
        <Link href={issueHref}>#{at}</Link>
        <Text dimColor> · {now.branch} · {now.repo}</Text>
        {now.prs.length > 0 && <Text dimColor> · PR(s): </Text>}
        {now.prs.map((pr, at) => (
          <Box key={`pr-${pr.number}`}>
            {at > 0 && <Text dimColor> | </Text>}
            <Link href={pr.url}>#{pr.number}</Link>
            <Text dimColor> ({pr.status})</Text>
          </Box>
        ))}
      </Box>
    )
  })
}
