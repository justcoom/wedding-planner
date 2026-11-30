import { useEffect } from 'react'
import { getRows, type Guest, type TableRow } from '../lib/db'

/** Схема рассадки для координатора: каждый стол — список гостей по местам. */
export function PrintSeating({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add('printing')
    return () => document.body.classList.remove('printing')
  }, [])

  const tables = [...getRows('tables')].sort((a, b) => a.number - b.number)
  const guests = [...getRows('guests')].filter((g) => g.name.trim() !== '')

  return (
    <div className="print-root">
      <div className="print-toolbar no-print">
        <button className="btn" onClick={() => window.print()}>🖨 Печать / Сохранить в PDF</button>
        <button className="btn secondary" onClick={onClose}>Закрыть</button>
      </div>

      <h1 className="print-title">Рассадка гостей</h1>

      {tables.map((t) => {
        const seated: Guest[] = guests
          .filter((g) => g.table_id === t.id)
          .sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99))
        return (
          <div className="seating-table" key={t.id}>
            <h2 className="st-title">
              {t.title}
              <span className="st-count"> — {seated.length}/{t.capacity}</span>
            </h2>
            {seated.length === 0 ? (
              <p className="hint">Стол пуст</p>
            ) : (
              <ol className="st-list">
                {seated.map((g) => (
                  <li key={g.id}>
                    {g.name}
                    {g.seat != null ? <span className="st-seat"> · место {g.seat + 1}</span> : ''}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )
      })}
      {tables.length === 0 && <p className="hint">Столов пока нет.</p>}
    </div>
  )
}
