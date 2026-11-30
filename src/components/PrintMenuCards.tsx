import { useEffect } from 'react'
import { getRows, type Guest, type TableRow } from '../lib/db'

/** Персональные меню-карточки: по одной на каждого гостя, который придёт.
    Печать А4, сетка — линии отреза между карточками. */
export function PrintMenuCards({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add('printing')
    return () => document.body.classList.remove('printing')
  }, [])

  const guests: Guest[] = [...getRows('guests')]
    .filter((g) => g.rsvp_will_come === true && g.name.trim() !== '')
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  const tables = [...getRows('tables')]

  return (
    <div className="print-root">
      <div className="print-toolbar no-print">
        <button className="btn" onClick={() => window.print()}>🖨 Печать / Сохранить в PDF</button>
        <button className="btn secondary" onClick={onClose}>Закрыть</button>
      </div>

      <h1 className="print-title">Меню гостей</h1>

      <div className="menu-cards">
        {guests.length === 0 && <p className="hint">Нет ни одного гостя со статусом «придёт».</p>}
        {guests.map((g) => {
          const table = tables.find((t) => t.id === g.table_id)
          const drinks = g.rsvp_drinks ?? []
          return (
            <div className="menu-card" key={g.id}>
              <div className="mc-name">{g.name}</div>
              {table && <div className="mc-table">{table.title}</div>}
              <div className="mc-row"><span>Салат</span><b>{g.salad || 'уточняется'}</b></div>
              <div className="mc-row"><span>Горячее</span><b>{g.main_dish || 'уточняется'}</b></div>
              <div className="mc-row"><span>Напитки</span><b>{drinks.length ? drinks.join(', ') : '—'}</b></div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
