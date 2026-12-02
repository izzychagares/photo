const cheers = ['Core memory unlocked', 'Obsessed!', 'Iconic.', 'Slay!', 'Main character energy', 'The vibes are immaculate']
export const cheer = () => cheers[Math.floor(Math.random() * cheers.length)]
export const timeAgo = (unix: number) => {
  const s = Math.max(0, Date.now() / 1000 - unix)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m`
  if (s < 86400) return `${Math.floor(s / 3600)}h`
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`
  return new Date(unix * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
