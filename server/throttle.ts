/**
 * Brake per IP address, held in the memory of one function instance only: it stores
 * nothing and costs no database or Redis command. Vercel may run several instances,
 * so this stops plain floods, not a determined attacker.
 */
export function ipThrottle(limit: number) {
  let minute = 0
  const hits = new Map<string, number>()
  return (ip: string, now: number): boolean => {
    const current = Math.floor(now / 60_000)
    if (current !== minute) {
      minute = current
      hits.clear()
    }
    const count = (hits.get(ip) ?? 0) + 1
    hits.set(ip, count)
    return count <= limit
  }
}
