import { useRef, useState } from 'react'
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const lock = useRef(false)
  const run = async (fn) => {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError(null)
    try {
      return await fn()
    } catch (e) {
      setError(e)
      return undefined
    } finally {
      setBusy(false)
      lock.current = false
    }
  }
  return { busy, error, run, setError }
}
