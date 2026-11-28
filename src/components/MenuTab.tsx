import { deleteRow, getRows, upsertRow, type ExtraCost, type MenuItem, type Settings } from '../lib/db'
import { exportExcel } from '../lib/export'
import { Section } from './Section'

const SECTIONS = ['Фуршет', 'Стол молодожёнов', 'Столы гостей', 'Салаты', 'Горячее', 'Напитки', 'Торт']

export function MenuTab({ onPrint }: { onPrint: () => void }) {
  const items = getRows('menu_items')
  const settings = getRows('settings')[0] as Settings | undefined

  if (!settings) return <p className="hint">Загрузка…</p>

  const itemsTotal = items.reduce((s, i) => s + Number(i.qty) * Number(i.price), 0)
  const service = (itemsTotal * Number(settings.service_percent)) / 100
  const extrasTotal = (settings.extras ?? []).reduce((s, e) => s + Number(e.amount), 0)
  const grand = itemsTotal + service + extrasTotal
  const perPerson = grand / Math.max(1, Number(settings.person_count))

  const patchSettings = (p: Partial<Settings>) => upsertRow('settings', { ...settings, ...p })

  const patchExtra = (extra: ExtraCost, p: Partial<ExtraCost>) =>
    patchSettings({ extras: settings.extras.map((e) => (e.id === extra.id ? { ...e, ...p } : e)) })

  const addExtra = () =>
    patchSettings({
      extras: [...(settings.extras ?? []), { id: crypto.randomUUID(), title: '', amount: 0 }],
    })

  const removeExtra = (id: string) => patchSettings({ extras: settings.extras.filter((e) => e.id !== id) })

  const addItem = (section: string) => {
    const item: MenuItem = { id: crypto.randomUUID(), section, name: '', qty: 1, price: 0, note: '' }
    upsertRow('menu_items', item)
  }

  const patchItem = (item: MenuItem, p: Partial<MenuItem>) => upsertRow('menu_items', { ...item, ...p })

  const money = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 0 })

  return (
    <div>
      <div className="card">
        <div className="grid-2">
          <label className="field">
            <span>Название</span>
            <input className="input" value={settings.event_name}
              onChange={(e) => patchSettings({ event_name: e.target.value })} />
          </label>
          <label className="field">
            <span>Дата</span>
            <input className="input" type="date" value={settings.event_date}
              onChange={(e) => patchSettings({ event_date: e.target.value })} />
          </label>
          <label className="field">
            <span>Обслуживание, %</span>
            <input className="input" type="number" min={0} value={settings.service_percent}
              onChange={(e) => patchSettings({ service_percent: Number(e.target.value) || 0 })} />
          </label>
          <label className="field">
            <span>Персон для «на человека»</span>
            <input className="input" type="number" min={1} value={settings.person_count}
              onChange={(e) => patchSettings({ person_count: Number(e.target.value) || 1 })} />
          </label>
        </div>
      </div>

      {SECTIONS.map((section) => {
        const sectionItems = items.filter((i) => i.section === section)
        const subtotal = sectionItems.reduce((s, i) => s + Number(i.qty) * Number(i.price), 0)
        return (
          <Section key={section} title={section} right={subtotal ? `${money(subtotal)} ₽` : undefined}>
            {sectionItems.length === 0 && <p className="hint">Пусто. Добавьте блюда.</p>}
            {sectionItems.map((item) => (
              <div className="card compact" key={item.id}>
                <input
                  className="input grow"
                  value={item.name}
                  placeholder="Наименование"
                  onChange={(e) => patchItem(item, { name: e.target.value })}
                />
                <input
                  className="input num"
                  type="number" min={0} step="0.5"
                  value={item.qty}
                  onChange={(e) => patchItem(item, { qty: Number(e.target.value) })}
                />
                <input
                  className="input num"
                  type="number" min={0}
                  value={item.price}
                  onChange={(e) => patchItem(item, { price: Number(e.target.value) })}
                />
                <span className="amount">{money(Number(item.qty) * Number(item.price))}</span>
                <button className="icon-btn" title="Удалить" onClick={() => deleteRow('menu_items', item.id)}>🗑</button>
              </div>
            ))}
            <button className="btn secondary" onClick={() => addItem(section)}>+ Позиция</button>
          </Section>
        )
      })}

      <Section title="Дополнительные расходы">
        {(settings.extras ?? []).map((extra) => (
          <div className="card compact" key={extra.id}>
            <input
              className="input grow"
              value={extra.title}
              placeholder="Например: Подиум"
              onChange={(e) => patchExtra(extra, { title: e.target.value })}
            />
            <input
              className="input num"
              type="number" min={0}
              value={extra.amount}
              onChange={(e) => patchExtra(extra, { amount: Number(e.target.value) || 0 })}
            />
            <button className="icon-btn" title="Удалить" onClick={() => removeExtra(extra.id)}>🗑</button>
          </div>
        ))}
        <button className="btn secondary" onClick={addExtra}>+ Расход</button>
      </Section>

      <div className="row-actions">
        <button className="btn" onClick={exportExcel}>⬇ Excel: гости, смета, тайминг</button>
        <button className="btn secondary" onClick={onPrint}>🖨 Смета и тайминг (PDF)</button>
      </div>

      <div className="card totals">
        <div className="total-row"><span>Меню</span><b>{money(itemsTotal)} ₽</b></div>
        <div className="total-row"><span>Обслуживание {settings.service_percent}%</span><b>{money(service)} ₽</b></div>
        <div className="total-row"><span>Доп. расходы</span><b>{money(extrasTotal)} ₽</b></div>
        <div className="total-row grand"><span>ВСЕГО</span><b>{money(grand)} ₽</b></div>
        <div className="total-row"><span>На человека</span><b>{money(perPerson)} ₽</b></div>
      </div>
    </div>
  )
}
