import { useEffect, type ReactNode } from 'react'
import {
  getRows,
  type Guest,
  type MenuItem,
  type Settings,
  type TableRow,
  type Task,
  type TimelineItem,
} from '../lib/db'

const STATUS_RU: Record<Guest['status'], string> = {
  invited: 'Приглашён',
  confirmed: 'Подтвердил',
  declined: 'Отказ',
}
const CAT_RU: Record<Guest['category'], string> = {
  local: 'Местные',
  out: 'Иногородние',
}
const money = (n: number) => n.toLocaleString('ru-RU', { maximumFractionDigits: 0 })

export function PrintSheet({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add('printing')
    return () => document.body.classList.remove('printing')
  }, [])

  const settings = getRows('settings')[0] as Settings | undefined
  const guests = [...getRows('guests')].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  const tables = [...getRows('tables')].sort((a, b) => a.number - b.number)
  const items = getRows('menu_items')
  const timeline = [...getRows('timeline')].sort((a, b) => a.time.localeCompare(b.time))

  const sections = [...new Set(items.map((i) => i.section))]
  const itemsTotal = items.reduce((s, i) => s + Number(i.qty) * Number(i.price), 0)
  const servicePercent = Number(settings?.service_percent ?? 0)
  const service = (itemsTotal * servicePercent) / 100
  const extras = settings?.extras ?? []
  const extrasTotal = extras.reduce((s, e) => s + Number(e.amount), 0)
  const grand = itemsTotal + service + extrasTotal
  const perPerson = grand / Math.max(1, Number(settings?.person_count ?? 1))

  return (
    <div className="print-root">
      <div className="print-toolbar no-print">
        <button className="btn" onClick={() => window.print()}>🖨 Печать / Сохранить в PDF</button>
        <button className="btn secondary" onClick={onClose}>Закрыть</button>
      </div>

      <h1 className="print-title">{settings?.event_name || 'Свадьба'}</h1>
      <p className="print-sub">
        {settings?.event_date ? `Дата: ${new Date(settings.event_date).toLocaleDateString('ru-RU')}. ` : ''}
        Гостей: {guests.length}. Персон для расчёта: {settings?.person_count ?? '—'}.
      </p>

      <h2>Смета</h2>
      <table className="print-table">
        <thead>
          <tr><th>Наименование</th><th>Кол-во</th><th>Цена, ₽</th><th>Сумма, ₽</th></tr>
        </thead>
        <tbody>
          {sections.map((section) => (
            <SectionRows key={section} section={section} items={items.filter((i) => i.section === section)} />
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={3}>Меню</td><td>{money(itemsTotal)}</td></tr>
          <tr><td colSpan={3}>Обслуживание {servicePercent}%</td><td>{money(service)}</td></tr>
          {extras.map((e) => (
            <tr key={e.id}><td colSpan={3}>{e.title}</td><td>{money(Number(e.amount))}</td></tr>
          ))}
          <tr className="grand"><td colSpan={3}>ВСЕГО</td><td>{money(grand)}</td></tr>
          <tr><td colSpan={3}>На человека</td><td>{money(perPerson)}</td></tr>
        </tfoot>
      </table>

      <h2>Тайминг</h2>
      <table className="print-table">
        <thead><tr><th>Время</th><th>Событие</th><th>Ответственный</th></tr></thead>
        <tbody>
          {timeline.map((t: TimelineItem) => (
            <tr key={t.id}><td>{t.time}</td><td>{t.action}</td><td>{t.owner}</td></tr>
          ))}
        </tbody>
      </table>

      <h2>Гости и рассадка</h2>
      <table className="print-table">
        <thead>
          <tr><th>ФИО</th><th>Категория</th><th>Статус</th><th>Салат</th><th>Горячее</th><th>Стол</th></tr>
        </thead>
        <tbody>
          {guests.map((g: Guest) => (
            <tr key={g.id}>
              <td>{g.name}</td>
              <td>{CAT_RU[g.category]}</td>
              <td>{STATUS_RU[g.status]}</td>
              <td>{g.salad}</td>
              <td>{g.main_dish}</td>
              <td>{tables.find((t) => t.id === g.table_id)?.title ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="print-footnote">Обновлено: {new Date().toLocaleString('ru-RU')}</p>
    </div>
  )
}

function SectionRows({ section, items }: { section: string; items: MenuItem[] }): ReactNode {
  return (
    <>
      <tr className="section-row"><td colSpan={4}>{section}</td></tr>
      {items.map((it) => (
        <tr key={it.id}>
          <td>{it.name}{it.note ? ` (${it.note})` : ''}</td>
          <td>{it.qty}</td>
          <td>{money(Number(it.price))}</td>
          <td>{money(Number(it.qty) * Number(it.price))}</td>
        </tr>
      ))}
    </>
  )
}
