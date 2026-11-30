import { deleteRow, getRows, upsertRow, type Contractor, type ExtraCost, type MenuItem, type Settings } from '../lib/db'
import { Section } from './Section'

const CATS = [
  'Площадка', 'Банкет', 'Фотограф', 'Видеограф', 'Ведущий', 'Музыка',
  'Декор', 'Торт', 'Наряды', 'Кольца', 'Пригласительные', 'Цветы',
  'Транспорт', 'Красота', 'Прочее',
]

const money = (n: number) => Math.round(Number(n)).toLocaleString('ru-RU')

export function BudgetTab() {
  // свежие подрядчики сверху; категория остаётся видна в селекте карточки
  const contractors = [...getRows('contractors')].sort((a, b) =>
    String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
  )

  // банкет подтягивается из раздела «Меню» (позиции + сервисный сбор + доп. расходы)
  const menuItems = getRows('menu_items') as MenuItem[]
  const settings = getRows('settings')[0] as Settings | undefined
  const menuTotal = menuItems.reduce((s, i) => s + Number(i.qty) * Number(i.price), 0)
  const menuService = (menuTotal * Number(settings?.service_percent ?? 0)) / 100
  const menuExtras = (settings?.extras ?? []).reduce((s, e) => s + Number(e.amount), 0)
  const banquet = menuTotal + menuService + menuExtras
  const menuBySection = menuItems.reduce<Record<string, number>>((acc, i) => {
    acc[i.section] = (acc[i.section] ?? 0) + Number(i.qty) * Number(i.price)
    return acc
  }, {})

  const total = contractors.reduce((s, c) => s + Number(c.total), 0) + banquet
  const paid = contractors.reduce((s, c) => s + Number(c.paid), 0)
  const rest = total - paid
  const percent = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0

  const add = () => {
    const c: Contractor = {
      id: crypto.randomUUID(), name: '', category: 'Прочее',
      total: 0, paid: 0, contact: '', notes: '',
    }
    upsertRow('contractors', c)
  }

  const patch = (c: Contractor, p: Partial<Contractor>) => upsertRow('contractors', { ...c, ...p })

  return (
    <div>
      <div className="card totals">
        <div className="total-row"><span>Всего по подрядчикам</span><b>{money(total)} ₽</b></div>
        <div className="total-row"><span>Внесено</span><b>{money(paid)} ₽</b></div>
        <div className="total-row grand"><span>Осталось внести</span><b>{money(rest)} ₽</b></div>
        <div className="progress" style={{ marginTop: 8 }}>
          <div className="progress-bar" style={{ width: `${percent}%` }} />
        </div>
        <p className="hint">Оплачено {percent}% бюджета</p>
      </div>

      <button className="btn" onClick={add}>+ Подрядчик</button>

      <Section title="Подрядчики">
        {contractors.length === 0 && (
          <p className="hint">Добавьте подрядчиков: площадка, фотограф, ведущий… Для каждого считаются предоплата и остаток.</p>
        )}
        <div className="cards-grid">
        {contractors.map((c) => {
          const left = Number(c.total) - Number(c.paid)
          const pct = Number(c.total) > 0 ? Math.min(100, Math.round((Number(c.paid) / Number(c.total)) * 100)) : 0
          return (
            <div className="card contractor" key={c.id}>
              <div className="contractor-head">
                <input
                  className="input name"
                  value={c.name}
                  placeholder="Название / имя"
                  onChange={(e) => patch(c, { name: e.target.value })}
                />
                <select
                  className="input cat"
                  value={c.category}
                  onChange={(e) => patch(c, { category: e.target.value })}
                >
                  {CATS.map((cat) => <option key={cat} value={cat}>{cat}</option>)}
                </select>
                <button className="icon-btn" title="Удалить" onClick={() => deleteRow('contractors', c.id)}>🗑</button>
              </div>
              <input
                className="input contact"
                value={c.contact}
                placeholder="Телефон / контакт"
                onChange={(e) => patch(c, { contact: e.target.value })}
              />
              <div className="contractor-money">
                <label className="inline-label">
                  Стоимость
                  <input
                    className="input num wide"
                    type="number" min={0}
                    value={c.total}
                    onChange={(e) => patch(c, { total: Number(e.target.value) })}
                  />
                </label>
                <label className="inline-label">
                  Внесено
                  <input
                    className="input num wide"
                    type="number" min={0}
                    value={c.paid}
                    onChange={(e) => patch(c, { paid: Number(e.target.value) })}
                  />
                </label>
                <span className={left > 0 ? 'left-badge due' : 'left-badge ok'}>
                  {left > 0 ? `Осталось ${money(left)} ₽` : 'Оплачено ✓'}
                </span>
              </div>
              <div className="progress">
                <div className="progress-bar" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
        </div>
      </Section>

      <Section title="Банкет (из меню)">
        <p className="hint">
          Суммы подтягиваются из раздела «Меню» и обновляются автоматически.
          {menuService > 0 && ` Сервисный сбор ${settings?.service_percent}% — ${money(menuService)} ₽.`}
        </p>
        {Object.entries(menuBySection).map(([sec, sum]) => (
          <div className="summary-row" key={sec}><span>{sec}</span><b>{money(sum)} ₽</b></div>
        ))}
        {menuExtras > 0 && (
          <div className="summary-row"><span>Доп. расходы</span><b>{money(menuExtras)} ₽</b></div>
        )}
        <div className="summary-row"><span><b>Итого банкет</b></span><b>{money(banquet)} ₽</b></div>
      </Section>
    </div>
  )
}
