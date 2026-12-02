import { useEffect, useState } from 'react'

/** Two-tap confirm for destructive buttons: first tap arms, second tap (within 3s) runs. */
export function useConfirmTap(action: () => void) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 3000)
    return () => clearTimeout(t)
  }, [armed])
  return { armed, onClick: () => (armed ? (setArmed(false), action()) : setArmed(true)) }
}
