import { useEffect, useState } from 'react'

/**
 * Nilai yang baru "berubah" setelah user berhenti mengetik (Quest 17).
 * Dipakai untuk search supaya satu kata tidak menghasilkan 5 request.
 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])

  return debounced
}