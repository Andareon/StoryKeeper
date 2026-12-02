import { isDiscovered } from '../domain.js'
import { syncChildLinks, syncSymmetric } from '../db/links.js'

export async function saveLocation(db, draft) {
  const saved = await db.put('locations', draft, { touch: false })
  await syncChildLinks(db, {
    childStore: 'characters',
    childField: 'locationIds',
    ownerId: saved.id,
    nextIds: saved.characterIds,
  })
  await syncSymmetric(db, 'locations', 'linkedLocationIds', saved.id, saved.linkedLocationIds)
  await db.touch()
  return saved
}

export async function saveCharacter(db, draft) {
  const saved = await db.put('characters', draft, { touch: false })
  await syncChildLinks(db, {
    childStore: 'locations',
    childField: 'characterIds',
    ownerId: saved.id,
    nextIds: saved.locationIds,
  })
  await syncChildLinks(db, {
    childStore: 'clues',
    childField: 'characterIds',
    ownerId: saved.id,
    nextIds: saved.clueIds,
  })
  await db.touch()
  return saved
}

export async function saveClue(db, draft) {
  const saved = await db.put('clues', draft, { touch: false })
  await syncSymmetric(db, 'clues', 'linkedClueIds', saved.id, saved.linkedClueIds)
  await syncChildLinks(db, {
    childStore: 'characters',
    childField: 'clueIds',
    ownerId: saved.id,
    nextIds: saved.characterIds,
  })
  await db.touch()
  return saved
}

export async function savePlain(db, store, draft) {
  return db.put(store, draft)
}

export async function markCluesFound(db, ids) {
  for (const id of ids || []) {
    const clue = db.cache.clues.find((item) => item.id === id)
    if (!clue || isDiscovered(clue.status)) continue
    await saveClue(db, { ...clue, status: 'found' })
  }
}

export async function rememberClueInSession(db, sessionId, clueId) {
  if (!sessionId || !clueId) return null
  const session = db.cache.sessions.find((item) => item.id === sessionId)
  if (!session) return null
  const found = new Set(session.foundClueIds || [])
  if (found.has(clueId)) return session
  return savePlain(db, 'sessions', {
    ...session,
    foundClueIds: [...found, clueId],
  })
}

export async function saveOrder(db, store, ordered) {
  for (let index = 0; index < ordered.length; index += 1) {
    await db.put(store, { ...ordered[index], order: index }, { touch: false })
  }
  if (ordered.length) await db.touch()
}
