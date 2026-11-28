import { beforeAll, describe, expect, it, vi } from 'vitest'

// заглушка supabase: db.ts создаёт клиент при импорте, сеть в тестах не нужна
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => ({
      upsert: async () => ({ error: null }),
      delete: () => ({ in: async () => ({ error: null }) }),
    }),
  }),
}))

// чистый localStorage, чтобы кэш начинался пустым
localStorage.removeItem('wp_cache_v1')
localStorage.removeItem('wp_queue_v1')

const db = await import('./db')
const { getRows, upsertRow } = db
type TableRow = import('./db').TableRow

function table(id: string, over: Partial<TableRow> = {}): TableRow {
  return { id, number: 1, title: `Стол ${id}`, capacity: 8, ...over }
}

beforeAll(() => {
  upsertRow('tables', table('a'))
  upsertRow('tables', table('b'))
  upsertRow('tables', table('c'))
})

describe('db.upsertRow: порядок строк', () => {
  it('редактирование строки сохраняет её позицию (не переносит в конец)', () => {
    expect(getRows('tables').map((t) => t.id)).toEqual(['a', 'b', 'c'])

    upsertRow('tables', { ...table('a'), capacity: 12 })

    expect(getRows('tables').map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(getRows('tables')[0].capacity).toBe(12)
  })

  it('новая строка добавляется в конец', () => {
    upsertRow('tables', table('d'))
    expect(getRows('tables').map((t) => t.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})
