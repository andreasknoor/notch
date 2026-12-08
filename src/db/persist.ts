/**
 * Asks the browser not to evict our data when the device runs short of space. Chrome and
 * Safari decide silently, Firefox asks the user. It does not protect against the user
 * clearing website data.
 */
const ASKED = 'notch.persistAsked'
/** after a refusal, wait before asking again: browsers may agree later, Firefox may prompt */
const AGAIN_AFTER = 7 * 86_400_000

let pending: Promise<unknown> = Promise.resolve()

export function requestPersistence() {
  pending = (async () => {
    const { storage } = navigator
    if (!storage?.persist || (await storage.persisted())) return
    if (Date.now() - Number(localStorage.getItem(ASKED) ?? 0) < AGAIN_AFTER) return
    localStorage.setItem(ASKED, String(Date.now()))
    await storage.persist()
  })().catch(() => undefined)
  return pending
}

/** undefined where the browser cannot tell */
export async function isPersisted(): Promise<boolean | undefined> {
  await pending
  return navigator.storage?.persisted?.().catch(() => undefined)
}
