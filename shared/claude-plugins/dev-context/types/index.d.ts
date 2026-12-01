declare module 'claude-code' {
  interface PluginState {
    'dev-context': {
      issue: number | null
      line: {
        branch: string
        repo: string
        prs: { number: number; url: string; status: string }[]
      } | null
    }
  }
}
