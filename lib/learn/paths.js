import rust from '@/data/learn/rust.json'

// Learning paths served under /learn/<id>. Add a new path by adding its JSON here.
export const PATHS = { rust }

export function itemIds(path) {
  return new Set([...path.stages.flatMap((s) => s.items), ...(path.shelf || [])].map((i) => i.id))
}
