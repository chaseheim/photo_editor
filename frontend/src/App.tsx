import { useEffect, useState } from 'react'

type Health = { status: string; version: string }

function App() {
  const [health, setHealth] = useState<Health | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch('/healthz')
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<Health>
      })
      .then(setHealth)
      .catch((e: Error) => setError(e.message))
  }, [])

  return (
    <main className="app">
      <h1>Photo Editor</h1>
      <p>The web server is running. Editing tools are coming soon.</p>
      <p className="status">
        Backend:{' '}
        {error ? (
          <span className="bad">unreachable ({error})</span>
        ) : health ? (
          <span className="ok">
            {health.status} (v{health.version})
          </span>
        ) : (
          'checking…'
        )}
      </p>
    </main>
  )
}

export default App
