import { getRows, type Settings, type Task } from '../lib/db'
import { Section } from './Section'

const money = (n: number) => Math.round(Number(n)).toLocaleString('ru-RU')

interface Props {
  /** переход на вкладку; для гостей — с предустановленным фильтром */
  onGo: (tab: 'guests' | 'budget' | 'tasks' | 'seating', preset?: 'all' | 'noanswer') => void
}

export function DashboardTab({ onGo }: Props) {
  const settings = getRows('settings')[0] as Settings | undefined
  const guests = getRows('guests')
  const contractors = getRows('contractors')
  const tasks = getRows('tasks')

  // дни до свадьбы
  const daysLeft = settings?.event_date
    ? Math.ceil((new Date(settings.event_date + 'T12:00:00').getTime() - Date.now()) / 86400000)
    : null

  // гости
  const coming = guests.filter((g) => g.rsvp_will_come === true).length
  const declined = guests.filter((g) => g.rsvp_will_come === false).length
  const noAnswer = guests.filter((g) => !g.rsvp_answered_at).length

  // бюджет: подрядчики + банкет из меню
  const items = getRows('menu_items')
  const menuTotal = items.reduce((s, i) => s + Number(i.qty) * Number(i.price), 0)
  const service = (menuTotal * Number(settings?.service_percent ?? 0)) / 100
  const extras = (settings?.extras ?? []).reduce((s, e) => s + Number(e.amount), 0)
  const banquet = menuTotal + service + extras
  const total = contractors.reduce((s, c) => s + Number(c.total), 0) + banquet
  const paid = contractors.reduce((s, c) => s + Number(c.paid), 0)
  const percent = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0

  // дела: ближайшие по сроку невыполненные
  const open = tasks.filter((t) => !t.done)
  const nextTasks = [...open]
    .filter((t) => t.due_date)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
    .slice(0, 3)

  // блюда: придут, но не выбрали
  const needMenu = guests.filter((g) => g.rsvp_will_come === true && (!g.salad || !g.main_dish)).length

  return (
    <div>
      <div className="dash-hero">
        <span className="dash-days">{daysLeft !== null ? daysLeft : '—'}</span>
        <span className="dash-days-label">
          {daysLeft === null ? 'дата свадьбы не задана (Меню → Настройки)'
            : daysLeft > 0 ? ['день', 'дня', 'дней'][ruPlural(daysLeft)] + ' до свадьбы'
            : daysLeft === 0 ? 'свадьба сегодня! 🎉' : 'свадьба состоялась 🥂'}
        </span>
      </div>

      <div className="dash-grid">
        <button className="dash-tile" onClick={() => onGo('guests')}>
          <b>{coming}</b><span>придут</span>
          <small>{declined} отказ · {noAnswer} не ответили</small>
        </button>
        <button className="dash-tile" onClick={() => onGo('guests', 'noanswer')}>
          <b>{noAnswer}</b><span>не ответили</span>
          <small>написать напоминание →</small>
        </button>
        <button className="dash-tile" onClick={() => onGo('budget')}>
          <b>{percent}%</b><span>бюджет оплачен</span>
          <small>осталось {money(total - paid)} ₽ из {money(total)}</small>
        </button>
        <button className="dash-tile" onClick={() => onGo('tasks')}>
          <b>{open.length}</b><span>открытых дел</span>
          <small>{tasks.length ? `выполнено ${tasks.length - open.length} из ${tasks.length}` : 'список пуст'}</small>
        </button>
        <button className="dash-tile" onClick={() => onGo('seating')}>
          <b>{needMenu}</b><span>без выбора блюд</span>
          <small>придут, но без салата/горячего →</small>
        </button>
      </div>

      {nextTasks.length > 0 && (
        <Section title="Ближайшие дедлайны">
          {nextTasks.map((t: Task) => (
            <div className="summary-row" key={t.id}>
              <span>{t.title || '(без названия)'} — {new Date(t.due_date + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })}</span>
              <b>{assigneeRu(t.assignee)}</b>
            </div>
          ))}
        </Section>
      )}
    </div>
  )
}

function assigneeRu(a: string): string {
  return a ? a : ''
}

function ruPlural(n: number): number {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return 0
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 1
  return 2
}
