import { useEffect, useState } from 'react'
import { deleteRow, getRows, upsertRow, type Guest, type TableRow } from '../lib/db'
import { inviteStage } from '../lib/invite'
import { nextFreeSeat, oppositeSeat, seatCount, seatPos } from '../lib/seating'
import { Section } from './Section'

/** Числовое поле с черновиком: можно стирать и печатать заново, коммитится только валидное число */
function CapacityInput({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  return (
    <input
      className="input num"
      inputMode="numeric"
      value={draft}
      onChange={(e) => {
        const v = e.target.value
        setDraft(v)
        if (/^\d+$/.test(v) && Number(v) >= 1) onCommit(Number(v))
      }}
      onBlur={() => {
        if (!/^\d+$/.test(draft) || Number(draft) < 1) setDraft(String(value))
      }}
    />
  )
}

export function SeatingTab() {
  const tables = [...getRows('tables')].sort((a, b) => a.number - b.number)
  const guests = [...getRows('guests')].sort((a, b) => a.name.localeCompare(b.name, 'ru'))

  const addTable = () => {
    const n = tables.length ? Math.max(...tables.map((t) => t.number)) + 1 : 1
    const row: TableRow = { id: crypto.randomUUID(), number: n, title: `Стол №${n}`, capacity: 8 }
    upsertRow('tables', row)
  }

  // выбранный (взятый) гость — работает и как drag, и как тап-режим на телефоне
  const [picked, setPicked] = useState<string | null>(null)
  const [over, setOver] = useState<string | 'none' | null>(null)

  const seatedAt = (t: TableRow) => guests.filter((g) => g.table_id === t.id)
  const takenSeats = (t: TableRow) =>
    seatedAt(t).filter((g) => g.seat != null).map((g) => g.seat as number)

  // садим ровно одного гостя (члены семьи независимы): seatIdx — конкретное место, иначе первое свободное.
  // За полный стол посадить нельзя — обмен местами при этом работает (seatAt).
  const seat = (guestId: string | null | undefined, tableId: string | null, seatIdx?: number) => {
    if (!guestId) return
    const g = guests.find((x) => x.id === guestId)
    if (!g) return
    if (tableId === null) {
      upsertRow('guests', { ...g, table_id: null, seat: null })
    } else {
      const t = tables.find((x) => x.id === tableId)
      if (!t) return
      const alreadyHere = g.table_id === t.id
      if (!alreadyHere && seatedAt(t).length >= t.capacity) return // стол полон
      const idx = seatIdx ?? nextFreeSeat(t.capacity, takenSeats(t))
      upsertRow('guests', { ...g, table_id: tableId, seat: idx })
    }
    setPicked(null)
    setOver(null)
  }

  // пересадка на конкретное место: если место занято — гости меняются местами.
  // Полный стол закрыт для «чужих» — перестановки возможны только внутри стола.
  const seatAt = (t: TableRow, idx: number, guestId: string | null | undefined) => {
    if (!guestId) return
    const g = guests.find((x) => x.id === guestId)
    if (!g) return
    const alreadyHere = g.table_id === t.id
    if (!alreadyHere && seatedAt(t).length >= t.capacity) return
    const occupant = seatedAt(t).find((x) => x.seat === idx)
    if (occupant && occupant.id !== g.id) {
      // обмен: вытесненный занимает прежнее место нового (если оно в этом столе)
      upsertRow('guests', { ...occupant, seat: g.seat ?? nextFreeSeat(t.capacity, takenSeats(t)) })
    }
    upsertRow('guests', { ...g, table_id: t.id, seat: idx })
    setPicked(null)
    setOver(null)
  }

  const unassigned = guests.filter((g) => !g.table_id && g.name.trim() !== '')

  // починка данных: у двух гостей одного стола не может быть одно место,
  // а сидящий гость без места получает первое свободное (лечит дубликаты из старых версий)
  useEffect(() => {
    for (const t of tables) {
      const seated = guests.filter((g) => g.table_id === t.id)
      const claimed = new Map<number, string>() // seat → guestId
      const broken: Guest[] = []
      for (const g of seated) {
        if (g.seat == null || (claimed.has(g.seat) && claimed.get(g.seat) !== g.id)) broken.push(g)
        else claimed.set(g.seat, g.id)
      }
      if (!broken.length) continue
      const taken = [...claimed.keys()]
      for (const g of broken) {
        const idx = nextFreeSeat(t.capacity, taken)
        taken.push(idx)
        upsertRow('guests', { ...g, seat: idx })
      }
    }
  })

  // индикатор статуса ответа у имени гостя: придёт / отказ / отправлено-ждём
  const STAGE_DOT: Record<string, { cls: string; title: string }> = {
    coming: { cls: 'gdot-coming', title: 'Придёт' },
    declined: { cls: 'gdot-declined', title: 'Отказ' },
    sent: { cls: 'gdot-wait', title: 'Приглашение отправлено — ждём ответа' },
    answered: { cls: 'gdot-wait', title: 'Ответил, но без решения — уточните' },
    none: { cls: 'gdot-none', title: 'Приглашение ещё не отправлено' },
  }
  const dot = (g: Guest) => {
    const s = STAGE_DOT[inviteStage(g)]
    return <i className={`gdot ${s.cls}`} title={s.title} />
  }

  const chip = (g: Guest, seated: boolean) => (
    <span
      key={g.id}
      className={`chip draggable ${picked === g.id ? 'picked' : ''} ${
        g.rsvp_will_come === true && (!g.salad || !g.main_dish) ? 'need-menu' : ''
      }`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', g.id)
        setPicked(g.id)
      }}
      onDragEnd={() => {
        setPicked(null)
        setOver(null)
      }}
      onClick={() => setPicked(picked === g.id ? null : g.id)}
      title={seated ? 'Коснитесь, затем коснитесь свободного места, чтобы пересадить' : undefined}
    >
      {dot(g)}
      {g.name}
      {seated && (
        <button
          className="chip-x"
          title="Убрать за стол"
          onClick={(e) => {
            e.stopPropagation()
            seat(g.id, null)
          }}
        >
          ×
        </button>
      )}
    </span>
  )

  const dropHandlers = (id: string | 'none') => ({
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault()
      setOver(id)
    },
    onDragLeave: () => setOver((o) => (o === id ? null : o)),
    onDrop: (e: React.DragEvent) => {
      e.preventDefault()
      seat(e.dataTransfer.getData('text/plain') || picked, id === 'none' ? null : id)
    },
    onClick: () => {
      if (picked) seat(picked, id === 'none' ? null : id)
    },
  })

  return (
    <div>
      <div className="row-actions">
        <button className="btn" onClick={addTable}>+ Стол</button>
      </div>

      {tables.length === 0 && (
        <p className="hint">Столов пока нет — добавьте первый кнопкой «+ Стол».</p>
      )}

      <div
        className={`dropzone unassigned ${over === 'none' ? 'over' : ''}`}
        {...dropHandlers('none')}
      >
        <b>Без стола {unassigned.length ? `(${unassigned.length})` : ''}</b>
        <div className="chips">
          {unassigned.length === 0 && <span className="hint">Все гости рассажены 👍</span>}
          {unassigned.map((g) => chip(g, false))}
        </div>
      </div>

      <Section title="Столы">
        <div className="tables-grid">
          {tables.map((t) => {
            const seated = seatedAt(t)
            const full = seated.length >= t.capacity
            const n = seatCount(t.capacity, takenSeats(t))
            const withSeat = seated.filter((g) => g.seat != null)
            const withoutSeat = seated.filter((g) => g.seat == null)
            return (
              <div
                key={t.id}
                className={`card table-drop ${over === t.id ? 'over' : ''} ${full ? 'full' : ''}`}
                {...dropHandlers(t.id)}
              >
                <div className="card-head table-top">
                  <input
                    className="input grow"
                    value={t.title}
                    placeholder="Название стола"
                    onChange={(e) => upsertRow('tables', { ...t, title: e.target.value })}
                  />
                  <button className="icon-btn" title="Удалить стол" onClick={() => deleteRow('tables', t.id)}>🗑</button>
                </div>
                <div className="table-controls">
                  <label className="inline-label">
                    макс. мест
                    <CapacityInput
                      value={t.capacity}
                      onCommit={(num) => upsertRow('tables', { ...t, capacity: num })}
                    />
                  </label>
                  <span className={full ? 'badge red' : 'badge green'}>занято {seated.length}/{t.capacity}</span>
                </div>
                {/* круглая карта стола: каждый гость на своём месте */}
                <div className="table-circle">
                  <div className="table-center">
                    <span className="table-center-title">{t.title}</span>
                    <span className="table-center-count">{seated.length}/{t.capacity}</span>
                  </div>
                  {Array.from({ length: n }, (_, i) => {
                    const g = withSeat.find((x) => x.seat === i)
                    const pos = seatPos(i, n)
                    const opp = oppositeSeat(i, n)
                    const oppGuest = opp != null ? withSeat.find((x) => x.seat === opp) : undefined
                    if (!g) {
                      return (
                        <button
                          key={i}
                          className={`seat-slot ${picked ? 'active' : ''}`}
                          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                          title={oppGuest ? `Место ${i + 1} — напротив: ${oppGuest.name}` : `Место ${i + 1}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (picked) seatAt(t, i, picked)
                          }}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            seatAt(t, i, e.dataTransfer.getData('text/plain') || picked)
                          }}
                        >
                          {i + 1}
                        </button>
                      )
                    }
                    return (
                      <span
                        key={i}
                        className={`chip draggable seated ${picked === g.id ? 'picked' : ''} ${
                          g.rsvp_will_come === true && (!g.salad || !g.main_dish) ? 'need-menu' : ''
                        }`}
                        style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', g.id)
                          setPicked(g.id)
                        }}
                        onDragEnd={() => {
                          setPicked(null)
                          setOver(null)
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          // если выбран другой гость — меняем их местами
                          if (picked && picked !== g.id) seatAt(t, i, picked)
                          else setPicked(picked === g.id ? null : g.id)
                        }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          seatAt(t, i, e.dataTransfer.getData('text/plain') || picked)
                        }}
                        title={oppGuest ? `Напротив: ${oppGuest.name}` : undefined}
                      >
                        {dot(g)}
                        {g.name || 'без имени'}
                        <button
                          className="chip-x"
                          title="Убрать за стол"
                          onClick={(e) => {
                            e.stopPropagation()
                            seat(g.id, null)
                          }}
                        >
                          ×
                        </button>
                      </span>
                    )
                  })}
                </div>
                {/* гости без назначенного места (например, посажены раньше) */}
                {withoutSeat.length > 0 && (
                  <div className="chips mt">
                    {withoutSeat.map((g) => chip(g, true))}
                  </div>
                )}
                {seated.length === 0 && <p className="hint">Пусто — бросьте гостя сюда или на свободное место.</p>}
              </div>
            )
          })}
        </div>
      </Section>

      <p className="hint">
        Точки у имён: <span className="gdot gdot-coming" /> придёт ·{' '}
        <span className="gdot gdot-declined" /> отказ ·{' '}
        <span className="gdot gdot-wait" /> отправлено, ждём ответа ·{' '}
        <span className="gdot gdot-none" /> не отправлено.
        <br />
        На компьютере: перетащите имя на стол или на конкретное место за круглым столом.
        На телефоне: коснитесь имени, затем коснитесь стола или свободного места.
        «×» у имени убирает гостя из-за стола. Чтобы поменять гостей местами, коснитесь
        одного и затем занятого места — они поменяются. Переполненные столы подсвечены красным.
        <b> Пунктирная оранжевая обводка</b> — гость придёт, но ещё не выбрал салат или горячее.
      </p>
    </div>
  )
}
