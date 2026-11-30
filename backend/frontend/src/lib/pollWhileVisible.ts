/** Runs `fn` every `ms` while the tab is visible, and at once when it becomes visible again. Returns the cleanup. */
export function pollWhileVisible(fn: () => void, ms: number): () => void {
  let timer: ReturnType<typeof setInterval> | undefined
  const schedule = () => {
    clearInterval(timer)
    timer = document.hidden ? undefined : setInterval(fn, ms)
  }
  const onVisibility = () => {
    if (!document.hidden) fn()
    schedule()
  }
  schedule()
  document.addEventListener('visibilitychange', onVisibility)
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
