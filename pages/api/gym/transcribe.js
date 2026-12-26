import { gymRoute } from '@/lib/gym/api'
import { transcribe, voiceConfigured } from '@/lib/gym/coach'

// Two minutes of speech is well under 1 MB; Vercel refuses bodies over 4.5 MB.
export const config = { maxDuration: 60, api: { bodyParser: { sizeLimit: '4mb' } } }

// POST { audio (base64), type, names } → { text }. The recording is passed on and forgotten.
export default gymRoute({
  async POST(req) {
    if (!voiceConfigured())
      throw new RangeError('Voice isn’t set up on this site. Type it instead.')
    return { text: await transcribe(req.body || {}) }
  },
})
