import { useState } from 'react'
import {
  deleteRow,
  getRows,
  upsertRow,
  type Guest,
  type Settings,
} from '../lib/db'
import { inviteStage, inviteUrl, reminderText, STAGE_LABELS } from '../lib/invite'
import { Section } from './Section'
import { InviteLinksModal } from './InviteLinksModal'

const SALADS = ['с креветкой', 'мясной']
const MAINS = ['рыба', 'стейк', 'медальоны']

/** Семья = одна карточка: группируем гостей по общему rsvp_token, порядок — как добавлены */
interface Family {
  token: string
  members: Guest[]
}

function groupFamilies(guests: Guest[]): Family[] {
  const families: Family[] = []
  const byToken = new Map<string, Guest[]>()
  for (const g of guests) {
    const list = byToken.get(g.rsvp_token)
    if (list) list.push(g)
    else {
      byToken.set(g.rsvp_token, [g])
      families.push({ token: g.rsvp_token, members: byToken.get(g.rsvp_token)! })
    }
  }
  return families
}

/** Частотный словарь: пустые значения не считаем */
function countBy(values: string[]): Record<string, number> {  const res: Record<string, number> = {}
  for (const v of values) {
    if (!v) continue
    res[v] = (res[v] ?? 0) + 1
  }
  return res
}

export function GuestsTab({ presetStage = 'all' }: { presetStage?: 'all' | 'noanswer' }) {
  const [guestSort, setGuestSort] = useState<'order' | 'alpha'>('order')
  const allGuests = getRows('guests')
  // «как добавлены» = свежие семьи сверху; «по алфавиту» — по имени
  const families = guestSort === 'alpha'
    ? [...groupFamilies(allGuests)].sort((a, b) =>
        a.members[0].name.localeCompare(b.members[0].name, 'ru'))
    : [...groupFamilies(allGuests)].sort((a, b) =>
        String(b.members[0].created_at ?? '').localeCompare(String(a.members[0].created_at ?? '')))
  const tables = [...getRows('tables')].sort((a, b) => a.number - b.number)
  // гости, которые придут — по ним считается сводка по банкету
  const comingGuests = allGuests.filter((g) => g.rsvp_will_come === true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [remindedId, setRemindedId] = useState<string | null>(null)
  const [linksOpen, setLinksOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [stageFilter, setStageFilter] = useState<'all' | 'coming' | 'declined' | 'noanswer'>(presetStage)
  // аккордеон «Меню»: на телефоне семьи по умолчанию свёрнуты, на компьютере — раскрыты
  const [menuOpen, setMenuOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      families
        .filter(
          (f) =>
            f.members.length > 1 &&
            typeof window.matchMedia === 'function' &&
            window.matchMedia('(max-width: 640px)').matches,
        )
        .map((f) => [f.token, false]),
    ),
  )

  // сколько дней осталось до свадьбы — для напоминаний о неответивших
  const settings = getRows('settings')[0] as Settings | undefined
  const daysLeft = settings?.event_date
    ? Math.ceil((new Date(settings.event_date + 'T12:00:00').getTime() - Date.now()) / 86400000)
    : null

  const copyInvite = (g: Guest) => {
    void navigator.clipboard.writeText(inviteUrl(g))
    setCopiedId(g.id)
    setTimeout(() => setCopiedId(null), 1500)
    markSent(g)
  }

  // копирование ссылки = приглашение отправлено (у семьи — всем членам сразу)
  const markSentToken = (token: string) => {
    for (const x of getRows('guests')) {
      if (x.rsvp_token === token && !x.invite_sent_at) {
        upsertRow('guests', { ...x, invite_sent_at: new Date().toISOString() })
      }
    }
  }
  const markSent = (g: Guest) => markSentToken(g.rsvp_token)

  // напоминание: готовый текст + персональная ссылка — в буфер для WhatsApp/Telegram
  const remindFamily = (members: Guest[]) => {
    const head = members[0]
    void navigator.clipboard.writeText(reminderText(members.map((m) => m.name), inviteUrl(head)))
    setRemindedId(head.id)
    setTimeout(() => setRemindedId(null), 1500)
  }

  // сброс «отправлено»: бейдж «отправлено» кликабелен, у семьи — всем членам сразу
  const unmarkSentToken = (token: string) => {
    for (const x of getRows('guests')) {
      if (x.rsvp_token === token && x.invite_sent_at) {
        upsertRow('guests', { ...x, invite_sent_at: null })
      }
    }
  }

  const locals = allGuests.filter((g) => g.category === 'local').length
  const outOfTown = allGuests.filter((g) => g.category === 'out').length
  const confirmed = allGuests.filter((g) => g.status === 'confirmed').length
  const sent = allGuests.filter((g) => g.invite_sent_at).length
  const answered = allGuests.filter((g) => g.rsvp_answered_at).length
  const coming = allGuests.filter((g) => g.rsvp_will_come === true).length
  const declined = allGuests.filter((g) => g.rsvp_will_come === false).length

  const blankGuest = (over: Partial<Guest>): Guest => ({
    id: crypto.randomUUID(),
    name: '',
    category: 'local',
    status: 'invited',
    salad: '',
    main_dish: '',
    table_id: null,
    seat: null,
    notes: '',
    // токен выдаст база своим default'ом — ставим плейсхолдер до первого flush
    rsvp_token: crypto.randomUUID(),
    invite_sent_at: null,
    rsvp_will_come: null,
    rsvp_drinks: [],
    rsvp_note: '',
    rsvp_answered_at: null,
    ...over,
  })

  const addGuest = () => upsertRow('guests', blankGuest({}))

  // член семьи: отдельная запись со своим меню, но та же ссылка-приглашение
  // (в карточке семьи он показывается внутри, не отдельной карточкой)
  const addFamilyMember = (head: Guest) =>
    upsertRow('guests', blankGuest({
      rsvp_token: head.rsvp_token,
      invite_sent_at: head.invite_sent_at,
      category: head.category,
      status: head.status,
      table_id: head.table_id,
    }))

  const patch = (g: Guest, p: Partial<Guest>) => upsertRow('guests', { ...g, ...p })

  // семейные поля (категория, статус, стол) — применяются ко всем членам
  const patchFamily = (members: Guest[], p: Partial<Guest>) => {
    for (const m of members) {
      if (Object.keys(p).some((k) => (m as unknown as Record<string, unknown>)[k] !== (p as unknown as Record<string, unknown>)[k])) {
        upsertRow('guests', { ...m, ...p })
      }
    }
  }

  // Ручная смена статуса синхронизирует RSVP-поля, чтобы бейдж этапа
  // и статистика реагировали сразу (гость сказал по телефону и т.п.):
  // «Подтвердил/Отказ» = записываем ответ за гостя, «Приглашён» = сброс ответа.
  const setFamilyStatus = (members: Guest[], status: Guest['status']) => {
    const willCome = status === 'confirmed' ? true : status === 'declined' ? false : null
    for (const m of members) {
      const p: Partial<Guest> = { status }
      if (willCome === null) {
        if (m.rsvp_will_come !== null) p.rsvp_will_come = null
        if (m.rsvp_answered_at) p.rsvp_answered_at = null
      } else {
        if (m.rsvp_will_come !== willCome) p.rsvp_will_come = willCome
        if (!m.rsvp_answered_at) p.rsvp_answered_at = new Date().toISOString()
      }
      if (Object.keys(p).length > 1) upsertRow('guests', { ...m, ...p })
    }
  }

  // удаление карточки семьи = удаление всех её членов
  const deleteFamily = (members: Guest[]) => {
    for (const m of members) deleteRow('guests', m.id)
  }

  // поиск + фильтр по статусу ответа
  const visibleFamilies = families.filter(({ members }) => {
    const head = members[0]
    const q = query.trim().toLowerCase()
    if (q && !members.some((m) => m.name.toLowerCase().includes(q))) return false
    if (stageFilter === 'coming') return head.rsvp_will_come === true
    if (stageFilter === 'declined') return head.rsvp_will_come === false
    if (stageFilter === 'noanswer') return !head.rsvp_answered_at
    return true
  })

  return (
    <div>
      <div className="stats-row">
        <div className="stat"><b>{allGuests.length}</b><span>гостей</span></div>
        <div className="stat"><b>{locals}</b><span>местных</span></div>
        <div className="stat"><b>{outOfTown}</b><span>иногородних</span></div>
        <div className="stat"><b>{confirmed}</b><span>подтвердили</span></div>
      </div>
      <div className="stats-row mt">
        <div className="stat"><b>{sent}</b><span>отправлено</span></div>
        <div className="stat"><b>{answered}</b><span>ответили</span></div>
        <div className="stat"><b>{coming}</b><span>придут</span></div>
        <div className="stat"><b>{declined}</b><span>отказ</span></div>
      </div>

      <div className="row-actions">
        <button className="btn" onClick={addGuest}>+ Гость</button>
        <button className="btn secondary" onClick={() => setLinksOpen(true)}>🔗 Ссылки всем</button>
        <button
          className="btn secondary"
          onClick={() => setGuestSort((s) => (s === 'order' ? 'alpha' : 'order'))}
          title="Порядок отображения гостей"
        >
          {guestSort === 'order' ? '↕ Как добавлены' : '↕ По алфавиту'}
        </button>
      </div>

      <div className="row-actions">
        <input
          className="input grow"
          placeholder="Поиск по имени…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          className="input"
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value as typeof stageFilter)}
          title="Фильтр по статусу ответа"
        >
          <option value="all">Все гости</option>
          <option value="coming">Придут</option>
          <option value="declined">Отказ</option>
          <option value="noanswer">Не ответили</option>
        </select>
      </div>

      <Section title="Сводка по банкету">
        {comingGuests.length === 0 ? (
          <p className="hint">Пока нет ни одного «придёт» — сводка заполнится после ответов гостей.</p>
        ) : (
          <>
            <div className="summary-cols">
              <div className="summary-col">
                <h4>Салаты</h4>
                {Object.entries(countBy(comingGuests.map((g) => g.salad)))
                  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
                  .map(([v, n]) => (
                    <div className="summary-row" key={v}><span>{v}</span><b>{n}</b></div>
                  ))}
              </div>
              <div className="summary-col">
                <h4>Горячее</h4>
                {Object.entries(countBy(comingGuests.map((g) => g.main_dish)))
                  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
                  .map(([v, n]) => (
                    <div className="summary-row" key={v}><span>{v}</span><b>{n}</b></div>
                  ))}
              </div>
              <div className="summary-col">
                <h4>Напитки</h4>
                {Object.entries(countBy(comingGuests.flatMap((g) => g.rsvp_drinks ?? [])))
                  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ru'))
                  .map(([v, n]) => (
                    <div className="summary-row" key={v}><span>{v}</span><b>{n}</b></div>
                  ))}
              </div>
            </div>
            <p className="hint">Считаются только гости со статусом «придёт» ({comingGuests.length} из {allGuests.length}).</p>
          </>
        )}
      </Section>

      <Section title="Гости">
        {families.length === 0 && <p className="hint">Нажмите «+ Гость», чтобы добавить первого гостя.</p>}
        {families.length > 0 && visibleFamilies.length === 0 && (
          <p className="hint">Никого не найдено — попробуйте изменить поиск или фильтр.</p>
        )}
        {visibleFamilies.map(({ token, members }) => {
          const head = members[0]
          const family = members.length > 1
          const table = tables.find((t) => t.id === head.table_id)
          const stage = inviteStage(head)
          const rsvpDetails = head.rsvp_note || ''
          return (
            <div className="card guest" key={token}>
              <div className="guest-main">
                <input
                  className="input name"
                  value={head.name}
                  placeholder="ФИО гостя"
                  onChange={(e) => patch(head, { name: e.target.value })}
                />
                <button className="icon-btn" title="Скопировать ссылку-приглашение" onClick={() => copyInvite(head)}>
                  {copiedId === head.id ? '✓' : '🔗'}
                </button>
                <button
                  className="icon-btn"
                  title={family ? 'Удалить семью целиком' : 'Удалить'}
                  onClick={() => deleteFamily(members)}
                >
                  🗑
                </button>
              </div>
              <div className="invite-badges">
                {(() => {
                  // клик по бейджу = ручная отметка ответа: «придёт» → «отказ» → сброс
                  const next = stage === 'coming' ? 'declined' : stage === 'declined' ? 'invited' : 'confirmed'
                  const hint =
                    stage === 'coming' ? 'Клик: поменять на «отказ»'
                    : stage === 'declined' ? 'Клик: сбросить ответ (вернуть в «не ответил»)'
                    : 'Клик: отметить «придёт» вручную'
                  return (
                    <button
                      className={`badge stage-${stage} badge-btn`}
                      title={hint}
                      onClick={() => setFamilyStatus(members, next as Guest['status'])}
                    >
                      {STAGE_LABELS[stage]}
                    </button>
                  )
                })()}
                {stage === 'sent' && (
                  <button
                    className="linklike"
                    title="Случайно отметили? Сбросить на «не отправлено» (у всей семьи)"
                    onClick={() => unmarkSentToken(token)}
                  >
                    сбросить
                  </button>
                )}
                {family && (
                  <span className="badge family" title="Общая ссылка-приглашение на всю семью">
                    семья · {members.length}
                  </span>
                )}
                <button className="linklike" onClick={() => addFamilyMember(head)} title="Добавить члена семьи с этой же ссылкой">
                  + член семьи
                </button>
                {head.rsvp_answered_at && (
                  <span className="hint">
                    ответ {new Date(head.rsvp_answered_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}
                  </span>
                )}
                {!head.rsvp_answered_at && (
                  <button
                    className="linklike"
                    title="Скопировать готовое напоминание с персональной ссылкой (для WhatsApp/Telegram)"
                    onClick={() => remindFamily(members)}
                  >
                    {remindedId === head.id ? '✓ скопировано' : '✉ напомнить'}
                  </button>
                )}
                {!head.rsvp_answered_at && daysLeft !== null && daysLeft <= 30 && (
                  <span
                    className="badge warn"
                    title={daysLeft >= 0 ? 'Гость ещё не ответил, до свадьбы осталось меньше месяца' : 'Гость так и не ответил'}
                  >
                    ⚠ {daysLeft >= 0 ? `ответа нет · ${daysLeft} дн.` : 'ответа нет'}
                  </span>
                )}
              </div>
              {rsvpDetails && <div className="rsvp-details">{rsvpDetails}</div>}
              <div className="guest-fields">
                <select
                  className="input"
                  value={head.category}
                  onChange={(e) => patchFamily(members, { category: e.target.value as Guest['category'] })}
                >
                  <option value="local">Местные</option>
                  <option value="out">Иногородние</option>
                </select>
                <select
                  className="input"
                  value={head.table_id ?? ''}
                  onChange={(e) => {
                    // каждый член семьи садится независимо
                    patch(head, { table_id: e.target.value || null, seat: null })
                  }}
                >
                  <option value="">— без стола —</option>
                  {tables.map((t) => (
                    <option key={t.id} value={t.id}>{t.title}</option>
                  ))}
                </select>
                {table && (
                  <span className="hint">
                    Занято {allGuests.filter((x) => x.table_id === table.id).length}/{table.capacity}
                  </span>
                )}
              </div>
              {/* блюда: по строке на каждого члена, у семьи — с именами.
                  Напитки показываем строкой под выбором (редактируются в анкете).
                  Секция складывается — на телефоне семьи по умолчанию свёрнуты */}
              <details
                className="menu-fold"
                open={menuOpen[token] ?? true}
                onToggle={(e) => setMenuOpen((p) => ({ ...p, [token]: (e.target as HTMLDetailsElement).open }))}
              >
                <summary>{family ? `Меню и напитки · ${members.length}` : 'Меню и напитки'}</summary>
                <div className={`member-rows${family ? '' : ' single'}`}>
                  {members.map((m) => (
                    <div className="member-row" key={m.id}>
                      {m.id !== head.id ? (
                        <input
                          className="input name"
                          value={m.name}
                          placeholder="ФИО члена семьи"
                          onChange={(e) => patch(m, { name: e.target.value })}
                        />
                      ) : family ? (
                        <span className="hint member-label">{head.name || 'Глава семьи'}</span>
                      ) : null}
                      <select className="input" value={m.salad} onChange={(e) => patch(m, { salad: e.target.value })}>
                        <option value="">Салат: не выбран</option>
                        {SALADS.map((s) => <option key={s} value={s}>Салат: {s}</option>)}
                      </select>
                      <select className="input" value={m.main_dish} onChange={(e) => patch(m, { main_dish: e.target.value })}>
                        <option value="">Горячее: не выбрано</option>
                        {MAINS.map((mm) => <option key={mm} value={mm}>Горячее: {mm}</option>)}
                      </select>
                      {m.id !== head.id && (
                        <button className="icon-btn" title="Удалить члена семьи" onClick={() => deleteRow('guests', m.id)}>🗑</button>
                      )}
                      {m.rsvp_drinks?.length ? (
                        <div className="member-drinks" title="Выбрано в анкете">🍷 {m.rsvp_drinks.join(', ')}</div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </details>
            </div>
          )
        })}
      </Section>

      {linksOpen && (
        <InviteLinksModal
          guests={allGuests}
          onMarkSentToken={markSentToken}
          onClose={() => setLinksOpen(false)}
        />
      )}
    </div>
  )
}
