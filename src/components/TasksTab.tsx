import { deleteRow, getRows, upsertRow, type Task } from '../lib/db'
import { Section } from './Section'

export function TasksTab() {
  // невыполненные сверху; в группе — сначала с дедлайном (горящие раньше),
  // затем без срока (свежие первыми)
  const tasks = [...getRows('tasks')].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      String(a.due_date ?? '9999').localeCompare(String(b.due_date ?? '9999')) ||
      String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
  )
  const done = tasks.filter((t) => t.done).length
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0

  const add = () => {
    const task: Task = { id: crypto.randomUUID(), title: '', assignee: '', done: false }
    upsertRow('tasks', task)
  }

  const patch = (task: Task, p: Partial<Task>) => upsertRow('tasks', { ...task, ...p })

  return (
    <div>
      <div className="card">
        <div className="progress">
          <div className="progress-bar" style={{ width: `${percent}%` }} />
        </div>
        <p className="hint">Выполнено {done} из {tasks.length} ({percent}%)</p>
      </div>

      <button className="btn" onClick={add}>+ Задача</button>

      <Section title="Список дел">
        {tasks.length === 0 && <p className="hint">Пока задач нет.</p>}
        <div className="cards-grid">
        {tasks.map((task) => {
          const days = task.due_date
            ? Math.ceil((new Date(task.due_date + 'T23:59:59').getTime() - Date.now()) / 86400000)
            : null
          return (
            <div className="card compact task" key={task.id}>
              <input
                type="checkbox"
                checked={task.done}
                onChange={(e) => patch(task, { done: e.target.checked })}
              />
              <div className="grow">
                <input
                  className={`input ${task.done ? 'done' : ''}`}
                  value={task.title}
                  placeholder="Что сделать"
                  onChange={(e) => patch(task, { title: e.target.value })}
                />
                <div className="task-meta">
                  <input
                    className="input owner"
                    value={task.assignee}
                    placeholder="Кто делает (необязательно)"
                    onChange={(e) => patch(task, { assignee: e.target.value })}
                  />
                  <input
                    className="input due"
                    type="date"
                    value={task.due_date ?? ''}
                    title="Срок выполнения"
                    onChange={(e) => patch(task, { due_date: e.target.value || null })}
                  />
                  {!task.done && days !== null && days < 0 && <span className="due-badge late">просрочено</span>}
                  {!task.done && days !== null && days >= 0 && days <= 3 && (
                    <span className="due-badge soon">{days === 0 ? 'срок сегодня' : `осталось ${days} дн.`}</span>
                  )}
                </div>
              </div>
              <button className="icon-btn" title="Удалить" onClick={() => deleteRow('tasks', task.id)}>🗑</button>
            </div>
          )
        })}
        </div>
      </Section>
    </div>
  )
}
