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

const isExpanded = atom(
  { plugin: 'dev-context', key: 'isExpanded' } as const,
  false,
)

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

type TimelineEvent = {
  event?: string
  source?: {
    issue?: {
      number?: number
      html_url?: string
      state?: string
      draft?: boolean
      auto_merge?: unknown
      pull_request?: { merged_at?: string | null }
    }
  }
}

function repoOf(url: string): string {
  const hit = /github\.com[:/]+([^/]+)\/(.+?)(?:\.git)?$/.exec(url)

  return hit?.[1] !== undefined && hit[2] !== undefined
    ? `${hit[1]}/${hit[2]}`
    : ''
}

function restStatusOf(pr: NonNullable<NonNullable<TimelineEvent['source']>['issue']>): string {
  if (pr.pull_request?.merged_at != null) return 'Merged'
  if (pr.state === 'closed') return 'Closed'
  if (pr.draft === true) return 'Draft'
  if (pr.auto_merge != null) return 'Queued'

  return 'Open'
}

function mentionedIn(events: TimelineEvent[]): Pr[] {
  const seen = new Map<number, Pr>()

  for (const one of events) {
    const pr = one.source?.issue

    if (
      one.event !== 'cross-referenced' ||
      pr?.pull_request == null ||
      pr.number === undefined ||
      pr.html_url === undefined
    ) {
      continue
    }

    seen.set(pr.number, {
      number: pr.number,
      url: pr.html_url,
      status: restStatusOf(pr),
    })
  }

  return [...seen.values()].sort((a, b) => a.number - b.number)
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
  const remote = await $.process.run(['git', 'remote', 'get-url', 'origin'], {
    cwd,
  })
  const repo = repoOf(remote.exitCode === 0 ? remote.stdout.trim() : '')
  const [owner, name] = repo.split('/')

  if (branch === '') {
    await update($, line, () => null)

    return 'git: no branch here'
  }

  if (repo === '' || owner === undefined || name === undefined) {
    await update($, line, () => null)

    return 'git: no github origin'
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
    const rest = await $.process.run(
      ['gh', 'api', `repos/${owner}/${name}/issues/${at}/timeline?per_page=100`,
        '-H', 'Accept: application/vnd.github+json'],
      { cwd },
    )

    if (rest.exitCode !== 0) {
      note = `gh api failed: ${rest.stderr.trim().split('\n')[0] ?? ''}`
    } else {
      try {
        prs = mentionedIn(JSON.parse(rest.stdout) as TimelineEvent[])
        note = `${prs.length} PR${prs.length === 1 ? '' : 's'} mentioning it (REST)`
      } catch {
        note = 'gh returned something unreadable'
      }
    }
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
    const { Box, Button, Link, Text } = $.ui.resolve(e)
    const now = await read($, line)
    const at = await read($, issue)

    if (now === null || at === null) {
      return next(e)
    }

    const issueHref = `https://github.com/${now.repo}/issues/${at}`
    const open = await read($, isExpanded)
    const many = now.prs.length > 1

    const head = (
      <Box>
        <Link href={issueHref}>#{at}</Link>
        <Text dimColor> · {now.branch} · {now.repo}</Text>
        {now.prs.length === 1 && now.prs[0] !== undefined && (
          <Box>
            <Text dimColor> · PR: </Text>
            <Link href={now.prs[0].url}>#{now.prs[0].number}</Link>
            <Text dimColor> ({now.prs[0].status})</Text>
          </Box>
        )}
        {many && (
          <Box>
            <Text dimColor> · </Text>
            <Button
              key="prs"
              label={`${now.prs.length} PRs ${open ? '▾' : '▸'}`}
              onPress={() => update($, isExpanded, was => !was)}
            />
          </Box>
        )}
      </Box>
    )

    if (!many || !open) {
      return head
    }

    return (
      <Box flexDirection="column">
        {head}
        {now.prs.map(pr => (
          <Box key={`pr-${pr.number}`}>
            <Text dimColor>  </Text>
            <Link href={pr.url}>#{pr.number}</Link>
            <Text dimColor> ({pr.status})</Text>
          </Box>
        ))}
      </Box>
    )
  })
}
