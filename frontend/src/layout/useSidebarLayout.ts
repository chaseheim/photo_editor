import { useEffect, useState } from 'react'
import { parseSidebarLayout, type SidebarLayout } from './split'

const STORAGE_KEY = 'photo-effects.sidebar'

function load(): SidebarLayout {
  try {
    return parseSidebarLayout(localStorage.getItem(STORAGE_KEY))
  } catch {
    // Storage can be blocked (private mode, strict settings). Use defaults.
    return parseSidebarLayout(null)
  }
}

/** Sidebar section sizes and collapsed state, remembered between visits. */
export function useSidebarLayout() {
  const [layout, setLayout] = useState<SidebarLayout>(load)
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(layout))
    } catch {
      // Not saving the layout is harmless.
    }
  }, [layout])
  return [layout, setLayout] as const
}
