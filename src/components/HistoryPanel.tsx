import { useEffect, useState } from 'react'
import { deleteRow, supabase, upsertRow, type TableName } from '../lib/db'

interface LogEntry {
  id: number
  entity: string
  entity_id: string | null
  op: 'INSERT' | 'UPDATE' | 'DELETE'
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  created_at: string
}

const ENTITY_RU: Record<string, string> = {
  guests: 'Гость', tables: 'Стол', menu_items: 'Позиция меню',
  timeline: 'Тайминг', tasks: 'Задача', contractors: 'Подрядчик', settings: 'Настройки',
}
const OP_RU: Record<string, string> = {
  INSERT: 'создание', UPDATE: 'изменение', DELETE: 'удаление',
}
const FIELD_RU: Record<string, string> = {
  name: 'Название', title: 'Название', action: 'Событие', category: 'Категория',
  status: 'Статус', salad: 'Салат', main_dish: 'Горячее', table_id: 'Стол',
  notes: 'Заметки', number: 'Номер', capacity: 'Мест', section: 'Раздел',
  qty: 'Кол-во', price: 'Цена', time: 'Время', owner: 'Ответственный',
  assignee: 'Кто', done: 'Готово', total: 'Стоимость', paid: 'Оплачено',
  contact: 'Контакт', event_name: 'Название', event_date: 'Дата',
  service_percent: 'Сервис, %', person_count: 'Персон', extras: 'Доп. расходы',
  invite_sent_at: 'Приглашение отправлено', rsvp_will_come: 'Придёт',
  rsvp_drinks: 'Напитки', rsvp_note: 'Пожелания', rsvp_answered_at: 'Ответ',
  rsvp_token: '',
  id: '', updated_at: '',
}

function diffFields(oldD: Record<string, unknown> | null, newD: Record<string, unknown> | null): string[] {
  if (!oldD || !newD) return []
  const keys = new Set([...Object.keys(oldD), ...Object.keys(newD)])
  const out: string[] = []
  for (const k of keys) {
    if (k === 'updated_at' || k === 'id') continue
    if (JSON.stringify(oldD[k]) !== JSON.stringify(newD[k])) {
      out.push(FIELD_RU[k] ?? k)
    }
  }
  return out
}

function rowTitle(data: Record<string, unknown> | null): string {
  if (!data) return ''
  const v = (data.name ?? data.title ?? data.action ?? data.category ?? '') as string
  return v
}

export function HistoryPanel({ onClose }: { onClose: () => void }) {
  const [entries, setEntries] = useState<LogEntry[] | null>(null)
  const [busy, setBusy] = useState<number | null>(null)

  useEffect(() => {
    supabase
      .from('changes_log')
      .select('*')
      .order('id', { ascending: false })
      .limit(80)
      .then(({ data }) => setEntries((data ?? []) as LogEntry[]))
  }, [])

  const rollback = async (e: LogEntry) => {
    setBusy(e.id)
    try {
      if (e.op === 'INSERT') {
        // откат создания — удалить запись (кроме общих настроек)
        if (e.entity_id && e.entity !== 'settings') {
          deleteRow(e.entity as TableName, e.entity_id)
        }
      } else if (e.old_data) {
        upsertRow(e.entity as TableName, e.old_data as never)
      }
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="history-overlay" onClick={onClose}>
      <div className="history-panel" onClick={(e) => e.stopPropagation()}>
        <div className="history-head">
          <h2>История изменений</h2>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>

        {entries === null && <p className="hint">Загрузка…</p>}
        {entries?.length === 0 && (
          <p className="hint">Пока пусто. История начнёт заполняться после выполнения SQL-миграции (budget_history.sql).</p>
        )}

        {entries?.map((e) => {
          const diffs = diffFields(e.old_data, e.new_data)
          const canRollback = e.op !== 'INSERT' || (e.entity_id && e.entity !== 'settings')
          return (
            <div className="history-item" key={e.id}>
              <div className="history-main">
                <div>
                  <b>{ENTITY_RU[e.entity] ?? e.entity}</b>
                  <span className={`history-op`}> · {OP_RU[e.op]}</span>
                  {rowTitle(e.new_data ?? e.old_data) && <span className="history-title">«{rowTitle(e.new_data ?? e.old_data)}»</span>}
                </div>
                {diffs.length > 0 && <div className="history-diff">{diffs.join(', ')}</div>}
                <div className="history-time">
                  {new Date(e.created_at).toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
              {canRollback && (
                <button className="btn secondary" disabled={busy === e.id} onClick={() => void rollback(e)}>
                  {busy === e.id ? '…' : e.op === 'INSERT' ? 'Удалить' : 'Откатить'}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
