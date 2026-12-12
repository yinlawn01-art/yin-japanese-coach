import { useEffect, useState } from 'react'

export function useObjectUrl(blob: Blob | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => {
      // Delay revoke so React StrictMode remounts and slow iOS <img> loads
      // do not hit a URL that was already torn down.
      window.setTimeout(() => URL.revokeObjectURL(next), 2500)
    }
  }, [blob])

  return url
}
