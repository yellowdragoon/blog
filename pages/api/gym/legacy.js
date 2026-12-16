import { gymRoute } from '@/lib/gym/api'
import { deleteLegacy, exportLegacy } from '@/lib/gym/legacy'

// Moving data stored the old way (readable on the server) into your device's records, once.
// GET → { records: [{ id, value }] }   DELETE → { deleted: true } once your device has it.
export default gymRoute({
  GET: async (req, res, uid) => ({ records: await exportLegacy(uid) }),
  async DELETE(req, res, uid) {
    await deleteLegacy(uid)
    return { deleted: true }
  },
})
