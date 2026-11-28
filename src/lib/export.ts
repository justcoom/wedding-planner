import * as XLSX from 'xlsx'
import {
  getRows,
  type Guest,
  type MenuItem,
  type Settings,
  type TableRow,
  type Task,
  type TimelineItem,
} from './db'

const STATUS_RU: Record<Guest['status'], string> = {
  invited: 'Приглашён',
  confirmed: 'Подтвердил',
  declined: 'Отказ',
}
const CAT_RU: Record<Guest['category'], string> = {
  local: 'Местные',
  out: 'Иногородние',
}

const money = (n: number) => Math.round(n * 100) / 100

export function exportExcel(): void {
  const settings = getRows('settings')[0] as Settings | undefined
  const guests = [...getRows('guests')].sort((a, b) => a.name.localeCompare(b.name, 'ru'))
  const tables = [...getRows('tables')].sort((a, b) => a.number - b.number)
  const items = getRows('menu_items')
  const timeline = [...getRows('timeline')].sort((a, b) => a.time.localeCompare(b.time))
  const tasks = getRows('tasks')

  const wb = XLSX.utils.book_new()

  // --- Гости ---
  const guestRows = guests.map((g, i) => ({
    '№': i + 1,
    'ФИО': g.name,
    'Категория': CAT_RU[g.category],
    'Статус': STATUS_RU[g.status],
    'Салат': g.salad,
    'Горячее': g.main_dish,
    'Стол': tables.find((t) => t.id === g.table_id)?.title ?? '',
    'Заметки': g.notes,
  }))
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(guestRows.length ? guestRows : [{ '№': '' }]),
    'Гости'
  )

  // --- Меню (смета) ---
  const menuRows: Record<string, string | number>[] = []
  const sections = [...new Set(items.map((i) => i.section))]
  let itemsTotal = 0
  for (const section of sections) {
    menuRows.push( { 'Раздел': section, 'Наименование': '', "Кол-во": '', "Цена": '', "Сумма": '' })
    for (const it of items.filter((i) => i.section === section)) {
      const sum = money(Number(it.qty) * Number(it.price))
      itemsTotal += sum
      menuRows.push( { 'Раздел': '', 'Наименование': it.name, 'Кол-во': Number(it.qty), Цена: Number(it.price), Сумма: sum })
    }
  }
  const servicePercent = Number(settings?.service_percent ?? 0)
  const service = money((itemsTotal * servicePercent) / 100)
  const extras = settings?.extras ?? []
  const extrasTotal = money(extras.reduce((s, e) => s + Number(e.amount), 0))
  const grand = money(itemsTotal + service + extrasTotal)
  const perPerson = money(grand / Math.max(1, Number(settings?.person_count ?? 1)))

  menuRows.push({})
  menuRows.push({ Наименование: 'Меню', Сумма: itemsTotal })
  menuRows.push({ Наименование: `Обслуживание ${servicePercent}%`, Сумма: service })
  for (const e of extras) {
    menuRows.push({ Наименование: e.title, Сумма: Number(e.amount) })
  }
  menuRows.push({ Наименование: 'ВСЕГО', Сумма: grand })
  menuRows.push({ Наименование: `На человека (${settings?.person_count ?? ''} пер.)`, Сумма: perPerson })

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(menuRows), 'Меню')

  // --- Тайминг ---
  const timelineRows = timeline.map((t) => ({
    Время: t.time,
    Событие: t.action,
    Ответственный: t.owner,
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(timelineRows), 'Тайминг')

  // --- Задачи ---
  const taskRows = tasks.map((t) => ({
    Готово: t.done ? 'да' : '',
    Задача: t.title,
    Кто: t.assignee,
  }))
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(taskRows), 'Задачи')

  const date = settings?.event_date || new Date().toISOString().slice(0, 10)
  XLSX.writeFile(wb, `свадьба-${date}.xlsx`)
}
