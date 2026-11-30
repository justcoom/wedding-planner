import { deleteRow, getRows, upsertRow, type TimelineItem } from '../lib/db'
import { Section } from './Section'

export function TimelineTab() {
  // пункты по времени; новый пункт создаётся с пустым временем — встаёт первым,
  // а после заполнения времени сам встаёт на своё место в хронологии
  const items = [...getRows('timeline')].sort((a, b) => a.time.localeCompare(b.time))

  const add = () => {
    const item: TimelineItem = { id: crypto.randomUUID(), time: '', action: '', owner: '' }
    upsertRow('timeline', item)
  }

  const patch = (item: TimelineItem, p: Partial<TimelineItem>) => upsertRow('timeline', { ...item, ...p })

  return (
    <div>
      <button className="btn" onClick={add}>+ Пункт тайминга</button>
      <Section title="Ход дня">
        {items.length === 0 && <p className="hint">Добавьте первый пункт — например «Встреча гостей».</p>}
        {items.map((item) => (
          <div className="card compact timeline" key={item.id}>
            <input
              className="input time"
              type="time"
              value={item.time}
              onChange={(e) => patch(item, { time: e.target.value })}
            />
            <div className="grow">
              <input
                className="input"
                value={item.action}
                placeholder="Что происходит"
                onChange={(e) => patch(item, { action: e.target.value })}
              />
              <input
                className="input owner"
                value={item.owner}
                placeholder="Ответственный (необязательно)"
                onChange={(e) => patch(item, { owner: e.target.value })}
              />
            </div>
            <button className="icon-btn" title="Удалить" onClick={() => deleteRow('timeline', item.id)}>🗑</button>
          </div>
        ))}
      </Section>
    </div>
  )
}

