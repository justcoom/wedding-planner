import { deleteRow, getRows, upsertRow, type Task } from '../lib/db'
import { Section } from './Section'

export function TasksTab() {
  // невыполненные сверху, внутри группы — свежие первыми
  const tasks = [...getRows('tasks')].sort(
    (a, b) => Number(a.done) - Number(b.done) || String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')),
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
        {tasks.map((task) => (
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
              <input
                className="input owner"
                value={task.assignee}
                placeholder="Кто делает (необязательно)"
                onChange={(e) => patch(task, { assignee: e.target.value })}
              />
            </div>
            <button className="icon-btn" title="Удалить" onClick={() => deleteRow('tasks', task.id)}>🗑</button>
          </div>
        ))}
        </div>
      </Section>
    </div>
  )
}
