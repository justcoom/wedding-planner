import { createClient } from '@supabase/supabase-js'

export const supabase = createClient(
  'https://tleqgsxnazcoefskdthm.supabase.co',
  'sb_publishable_lKaABnPg2lY-NpBc3wlzUQ_G2cyPOhG'
)

// ---------- Типы ----------

export interface Guest {
  id: string
  name: string
  category: 'local' | 'out'
  status: 'invited' | 'confirmed' | 'declined'
  salad: string
  main_dish: string
  table_id: string | null
  /** позиция за столом по кругу (0..N-1), null = не назначена */
  seat: number | null
  notes: string
  rsvp_token: string
  invite_sent_at: string | null
  rsvp_will_come: boolean | null
  rsvp_drinks: string[] | null
  rsvp_note: string | null
  rsvp_answered_at: string | null
  created_at?: string
}

export interface TableRow {
  id: string
  number: number
  title: string
  capacity: number
}

export interface MenuItem {
  id: string
  section: string
  name: string
  qty: number
  price: number
  note: string
}

export interface TimelineItem {
  id: string
  time: string
  action: string
  owner: string
  created_at?: string
}

export interface Task {
  id: string
  title: string
  assignee: string
  done: boolean
  due_date?: string | null
  created_at?: string
}

export interface Contractor {
  id: string
  name: string
  category: string
  total: number
  paid: number
  contact: string
  notes: string
  created_at?: string
}

export interface ExtraCost {
  id: string
  title: string
  amount: number
}

export interface Settings {
  id: number
  event_name: string
  event_date: string
  service_percent: number
  person_count: number
  extras: ExtraCost[]
}

export const TABLE_NAMES = ['tables', 'guests', 'menu_items', 'timeline', 'tasks', 'contractors', 'settings'] as const
export type TableName = (typeof TABLE_NAMES)[number]
export type AnyRow = Guest | TableRow | MenuItem | TimelineItem | Task | Contractor | Settings
export type RowMap = {
  tables: TableRow[]
  guests: Guest[]
  menu_items: MenuItem[]
  timeline: TimelineItem[]
  tasks: Task[]
  contractors: Contractor[]
  settings: Settings[]
}

// ---------- Состояние ----------

const CACHE_KEY = 'wp_cache_v1'
const QUEUE_KEY = 'wp_queue_v1'

type Queue = {
  upserts: { [T in TableName]?: AnyRow[] }
  deletes: { table: TableName; id: string }[]
}

const emptyMap = (): RowMap =>
  Object.fromEntries(TABLE_NAMES.map((t) => [t, []])) as unknown as RowMap

const emptyQueue = (): Queue => ({ upserts: {}, deletes: [] })

let cache: RowMap = loadFromStorage<RowMap>(CACHE_KEY) ?? emptyMap()
let queue: Queue = loadFromStorage<Queue>(QUEUE_KEY) ?? emptyQueue()

export type SaveState = 'loading' | 'saved' | 'saving' | 'offline' | 'error'
let saveState: SaveState = 'loading'

const listeners = new Set<() => void>()

function loadFromStorage<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function persist() {
  localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
}

function emit() {
  listeners.forEach((fn) => fn())
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

export function getSaveState(): SaveState {
  return saveState
}

export function getRows<T extends TableName>(table: T): RowMap[T] {
  return (cache[table] ?? []) as RowMap[T]
}

export function pendingCount(): number {
  return Object.values(queue.upserts).reduce((n, rows) => n + (rows?.length ?? 0), 0) + queue.deletes.length
}

// ---------- Запись (offline-first) ----------

let flushTimer: ReturnType<typeof setTimeout> | null = null

function enqueueUpsert(table: TableName, row: AnyRow) {
  const list = queue.upserts[table] ?? []
  queue.upserts[table] = [...list.filter((r) => r.id !== row.id), row]
  persist()
  saveState = 'saving'
  emit()
  scheduleFlush()
}

function enqueueDelete(table: TableName, id: string) {
  // если строка ещё не отправлялась на сервер — просто убираем её из очереди upsert'ов
  const list = queue.upserts[table]
  if (list) queue.upserts[table] = list.filter((r) => r.id !== id)
  if (!(cache[table] ?? []).length || existedOnServer(table, id)) {
    queue.deletes = [...queue.deletes.filter((d) => d.table !== table || d.id !== id), { table, id }]
  }
  persist()
  saveState = 'saving'
  emit()
  scheduleFlush()
}

// Считаем, что строка была на сервере, если она есть в кэше и не «висит» в очереди
function existedOnServer(table: TableName, id: string): boolean {
  const queued = queue.upserts[table]?.some((r) => r.id === id)
  if (queued) return false
  return true // после загрузки с сервера кэш отражает сервер; новые строки попадают в очередь и отсекаются выше
}

function scheduleFlush() {
  if (flushTimer) clearTimeout(flushTimer)
  flushTimer = setTimeout(flush, 600)
}

export async function flush(): Promise<void> {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  if (pendingCount() === 0) {
    if (saveState !== 'loading') {
      saveState = 'saved'
      emit()
    }
    return
  }
  if (!navigator.onLine) {
    saveState = 'offline'
    emit()
    return
  }

  try {
    for (const table of TABLE_NAMES) {
      const rows = queue.upserts[table]
      if (rows?.length) {
        const { error } = await supabase.from(table).upsert(rows)
        if (error) throw error
        queue.upserts[table] = []
      }
    }
    if (queue.deletes.length) {
      const byTable = new Map<TableName, string[]>()
      for (const d of queue.deletes) {
        byTable.set(d.table, [...(byTable.get(d.table) ?? []), d.id])
      }
      for (const [table, ids] of byTable) {
        const { error } = await supabase.from(table).delete().in('id', ids)
        if (error) throw error
        queue.deletes = queue.deletes.filter((d) => d.table !== table)
      }
    }
    persist()
    saveState = pendingCount() ? 'offline' : 'saved'
  } catch {
    saveState = 'error'
  }
  emit()
}

export function upsertRow<T extends TableName>(table: T, row: RowMap[T][number]) {
  const list = cache[table] as AnyRow[]
  // меняем на месте — порядок карточек в списках не прыгает при редактировании;
  // для новых строк проставляем created_at — по нему списки держат «новые сверху»
  cache[table] = (
    list.some((r) => r.id === row.id)
      ? list.map((r) => (r.id === row.id ? row : r))
      : [...list, { ...(row as object), created_at: (row as { created_at?: string }).created_at ?? new Date().toISOString() }]
  ) as never
  enqueueUpsert(table, row)
}

export function deleteRow(table: TableName, id: string) {
  const list = cache[table] as AnyRow[]
  const row = list.find((r) => r.id === id)
  if (!row) return
  cache[table] = list.filter((r) => r.id !== id) as never
  enqueueDelete(table, id)
  lastDeleted = { table, row, at: Date.now() }
  emit()
}

// ---------- Отмена удаления (undo) ----------

export interface DeletedInfo {
  table: TableName
  row: AnyRow
  at: number
}

let lastDeleted: DeletedInfo | null = null

export function getLastDeleted(): DeletedInfo | null {
  return lastDeleted
}

export function undoDelete(): boolean {
  if (!lastDeleted) return false
  const { table, row } = lastDeleted
  // если удаление ещё не улетело — просто убираем его из очереди
  queue.deletes = queue.deletes.filter((d) => !(d.table === table && d.id === row.id))
  persist()
  // восстанавливаем на сервере через RPC: без записи в журнал и с чисткой журнала
  supabase
    .rpc('undo_restore', { p_entity: table, p_row: row })
    .then(({ error }) => {
      // офлайн или RPC недоступен — запасной путь: восстановит обычным upsert'ом
      if (error) upsertRow(table, row)
    })
  cache[table] = [...(cache[table] as AnyRow[]), row] as never
  persist()
  lastDeleted = null
  emit()
  return true
}

// ---------- Загрузка ----------

export async function loadAll(): Promise<void> {
  saveState = 'saving'
  emit()
  const results = await Promise.allSettled(
    TABLE_NAMES.map((t) =>
      supabase
        .from(t)
        .select('*')
        // стабильный порядок: старые раньше новых; новые вкладки сортируют как «новые сверху»
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
    ),
  )
  let settingsConfirmedEmpty = false
  results.forEach((res, i) => {
    if (res.status === 'fulfilled' && !res.value.error) {
      ;(cache[TABLE_NAMES[i]] as AnyRow[]) = (res.value.data ?? []) as never
      // настройки точно пустые на сервере — можно создавать дефолт
      if (TABLE_NAMES[i] === 'settings' && (res.value.data ?? []).length === 0) {
        settingsConfirmedEmpty = true
      }
    }
    // таблица может ещё не существовать (миграция не выполнена) — тогда оставляем кэш
  })
  persist()
  saveState = 'saved'
  // дефолтные настройки создаём ТОЛЬКО если сервер подтвердил пустоту,
  // иначе рискуем затереть реальные данные дефолтами
  if (settingsConfirmedEmpty) ensureSettings()
  emit()
  void flush()
}

function ensureSettings() {
  if ((cache.settings ?? []).length === 0) {
    const defaults: Settings = {
      id: 1,
      event_name: 'Наша свадьба',
      event_date: '',
      service_percent: 15,
      person_count: 46,
      extras: [],
    }
    cache.settings = [defaults]
    enqueueUpsert('settings', defaults)
  }
}

window.addEventListener('online', () => void flush())

// ---------- Авторизация (magic link) ----------

export type Session = import('@supabase/supabase-js').Session

export function onAuthChange(cb: (session: Session | null) => void) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => cb(session))
  return () => data.subscription.unsubscribe()
}

export async function getSession(): Promise<Session | null> {
  const { data } = await supabase.auth.getSession()
  return data.session
}

export function signIn(email: string) {
  return supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: window.location.href, shouldCreateUser: false },
  })
}

export function signInWithPassword(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password })
}

export function verifyCode(email: string, code: string) {
  return supabase.auth.verifyOtp({ email, token: code.trim(), type: 'magiclink' })
}

export async function signOutAndReset(): Promise<void> {
  await supabase.auth.signOut()
  // вытираем локальный кэш, чтобы данные не остались на общем устройстве
  localStorage.removeItem(CACHE_KEY)
  localStorage.removeItem(QUEUE_KEY)
  location.reload()
}
