import { getRows, type Guest, type Settings, type Task } from '../lib/db'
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
  const items = getRows('menu_items')

  // дни до свадьбы
  const daysLeft = settings?.event_date
    ? Math.ceil((new Date(settings.event_date + 'T12:00:00').getTime() - Date.now()) / 86400000)
    : null

  // гости: соотношение ответов для полосы
  const coming = guests.filter((g) => g.rsvp_will_come === true).length
  const declined = guests.filter((g) => g.rsvp_will_come === false).length
  const noAnswer = guests.filter((g) => !g.rsvp_answered_at).length
  const totalGuests = guests.length
  const needMenu = guests.filter((g) => g.rsvp_will_come === true && (!g.salad || !g.main_dish)).length

  // последние ответы — живая лента
  const recent: Guest[] = [...guests]
    .filter((g) => g.rsvp_answered_at)
    .sort((a, b) => String(b.rsvp_answered_at).localeCompare(String(a.rsvp_answered_at)))
    .slice(0, 5)

  // бюджет: подрядчики + банкет из меню
  const menuTotal = items.reduce((s, i) => s + Number(i.qty) * Number(i.price), 0)
  const service = (menuTotal * Number(settings?.service_percent ?? 0)) / 100
  const extras = (settings?.extras ?? []).reduce((s, e) => s + Number(e.amount), 0)
  const total = contractors.reduce((s, c) => s + Number(c.total), 0) + menuTotal + service + extras
  const paid = contractors.reduce((s, c) => s + Number(c.paid), 0)
  const percent = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0

  // дела
  const open = tasks.filter((t) => !t.done)
  const doneCount = tasks.length - open.length
  const nextTasks: Task[] = [...open]
    .filter((t) => t.due_date)
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)))
    .slice(0, 3)

  return (
    <div>
      <div className="dash-hero">
        <div className="dash-hero-left">
          <span className="dash-days">{daysLeft !== null ? daysLeft : '—'}</span>
          <span className="dash-days-label">
            {daysLeft === null ? 'дата свадьбы не задана — укажите её в «Меню»'
              : daysLeft > 0 ? ['день', 'дня', 'дней'][ruPlural(daysLeft)] + ' до свадьбы'
              : daysLeft === 0 ? 'свадьба сегодня! 🎉'
              : 'свадьба состоялась 🥂'}
          </span>
        </div>
        <div className="dash-hero-right">
          <span className="dash-event">{settings?.event_name || 'Свадьба'}</span>
          {settings?.event_date && (
            <span className="dash-date">
              {new Date(settings.event_date + 'T12:00:00').toLocaleDateString('ru-RU', {
                day: 'numeric', month: 'long', year: 'numeric', weekday: 'long',
              })}
            </span>
          )}
        </div>
      </div>

      <div className="dash-grid">
        <button className="dash-tile" onClick={() => onGo('guests')}>
          <b>{coming}</b><span>придут</span>
          {/* полоса ответов: придут / отказ / молчат */}
          <div className="dash-bar">
            <i className="seg ok" style={{ width: `${pct(coming, totalGuests)}%` }} />
            <i className="seg bad" style={{ width: `${pct(declined, totalGuests)}%` }} />
            <i className="seg rest" style={{ width: `${pct(noAnswer, totalGuests)}%` }} />
          </div>
          <small>{declined} отказ · {noAnswer} молчат</small>
        </button>

        <button className="dash-tile" onClick={() => onGo('budget')}>
          <b>{percent}%</b><span>бюджета оплачено</span>
          <div className="dash-bar"><i className="seg fill" style={{ width: `${percent}%` }} /></div>
          <small>осталось {money(total - paid)} ₽ из {money(total)}</small>
        </button>

        <button className="dash-tile" onClick={() => onGo('tasks')}>
          <b>{open.length}</b><span>открытых дел</span>
          <div className="dash-bar"><i className="seg fill" style={{ width: `${pct(doneCount, tasks.length)}%` }} /></div>
          <small>
            {tasks.length ? `выполнено ${doneCount} из ${tasks.length}` : 'список пуст'}
            {nextTasks[0]?.due_date ? ` · срок: ${fmtShort(nextTasks[0].due_date)}` : ''}
          </small>
        </button>

        <button className="dash-tile" onClick={() => onGo('seating')}>
          <b>{needMenu}</b><span>без выбора блюд</span>
          <div className="dash-bar"><i className="seg warn" style={{ width: `${pct(needMenu, Math.max(coming, 1))}%` }} /></div>
          <small>придут, но без салата/горячего</small>
        </button>
      </div>

      <div className="dash-cols">
        <Section title="Ближайшие дедлайны">
          {nextTasks.length === 0 && <p className="hint">Дел со сроками нет — задайте дату задачам во вкладке «Дела».</p>}
          {nextTasks.map((t) => (
            <div className="summary-row" key={t.id}>
              <span>{t.title || '(без названия)'}</span>
              <b>{fmtShort(t.due_date)}</b>
            </div>
          ))}
        </Section>

        <Section title="Последние ответы">
          {recent.length === 0 && <p className="hint">Пока никто не ответил — как только гости заполнят анкету, здесь появятся их ответы.</p>}
          {recent.map((g) => (
            <div className="summary-row" key={g.id}>
              <span className="recent-name">
                <i className={`gdot ${g.rsvp_will_come ? 'gdot-coming' : 'gdot-declined'}`} />
                {g.name}
              </span>
              <b>{g.rsvp_will_come ? 'придёт' : 'отказ'}</b>
            </div>
          ))}
        </Section>
      </div>
    </div>
  )
}

const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0)

function fmtShort(d: string | null | undefined): string {
  if (!d) return ''
  return new Date(d + 'T12:00:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })
}

function ruPlural(n: number): number {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return 0
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 1
  return 2
}
