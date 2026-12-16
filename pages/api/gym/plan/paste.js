import { gymRoute } from '@/lib/gym/api'
import { readPastedPlan } from '@/lib/gym/coach'
import { getLibrary, setDraft } from '@/lib/gym/store'

// POST { text } → { draft, skipped }
// A plan pasted back from a Claude chat becomes the draft, to approve as usual.
export default gymRoute({
  async POST(req, res, uid) {
    const text = typeof req.body?.text === 'string' ? req.body.text.slice(0, 200_000) : ''
    const library = await getLibrary(uid)
    const known = new Set(library.exercises.map((e) => e.id))
    const { programme, skipped } = readPastedPlan(text, (id) => known.has(id))
    await setDraft(uid, programme)
    return { draft: programme, skipped }
  },
})
