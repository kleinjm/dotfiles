declare module 'claude-code' {
  interface PluginState {
    'james-claude': {
      issue: number | null
      line: {
        branch: string
        repo: string
        prs: { number: number; url: string; status: string }[]
      } | null
    }
  }
}
