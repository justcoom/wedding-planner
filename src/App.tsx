import { useEffect, useRef, useState } from 'react'
import {
  getSaveState,
  getLastDeleted,
  getRows,
  loadAll,
  onAuthChange,
  getSession,
  pendingCount,
  signInWithPassword,
  signOutAndReset,
  subscribe,
  undoDelete,
  type AnyRow,
  type DeletedInfo,
  type SaveState,
  type Session,
} from './lib/db'
import { exportExcel } from './lib/export'
import { AuthScreen } from './components/AuthScreen'
import { GuestsTab } from './components/GuestsTab'
import { MenuTab } from './components/MenuTab'
import { BudgetTab } from './components/BudgetTab'
import { TimelineTab } from './components/TimelineTab'
import { TasksTab } from './components/TasksTab'
import { SeatingTab } from './components/SeatingTab'
import { DashboardTab } from './components/DashboardTab'
import { PrintSheet } from './components/PrintSheet'
import { PrintMenuCards } from './components/PrintMenuCards'
import { PrintSeating } from './components/PrintSeating'
import { HistoryPanel } from './components/HistoryPanel'

const TABS = [
  { id: 'dash', label: 'Обзор', icon: '🏠' },
  { id: 'guests', label: 'Гости', icon: '👥' },
  { id: 'menu', label: 'Меню', icon: '🍽' },
  { id: 'seating', label: 'Рассадка', icon: '🪑' },
  { id: 'budget', label: 'Бюджет', icon: '💰' },
  { id: 'timeline', label: 'Тайминг', icon: '⏱' },
  { id: 'tasks', label: 'Дела', icon: '✅' },
] as const

type TabId = (typeof TABS)[number]['id']

const SAVE_LABELS: Record<SaveState, string> = {
  loading: 'Загрузка…',
  saved: 'Сохранено ✓',
  saving: 'Сохранение…',
  offline: `Офлайн — сохранится сам (${pendingCount()})`,
  error: 'Ошибка отправки, повторяем…',
}

function rowLabel(row: AnyRow): string {
  const r = row as unknown as Record<string, unknown>
  return String(r.name ?? r.title ?? r.action ?? r.category ?? 'запись')
}

export default function App() {
  const [, setVersion] = useState(0)
  // вкладка живёт в URL (#guests, #menu, …) — переживает перезагрузку и шарится ссылкой
  const [tab, setTabState] = useState<TabId>(() => {
    const h = window.location.hash.replace('#', '')
    return (TABS.some((t) => t.id === h) ? h : 'dash') as TabId
  })
  const [showPrint, setShowPrint] = useState(false)
  const [showMenuCards, setShowMenuCards] = useState(false)
  const [showSeating, setShowSeating] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  // предустановка фильтра гостей при переходе с дашборда
  const [guestsPreset, setGuestsPreset] = useState<'all' | 'noanswer'>('all')
  const [updateReady, setUpdateReady] = useState(false)
  const [snack, setSnack] = useState<DeletedInfo | null>(null)
  const lastSeenDeleteRef = useRef(0)
  // undefined = ещё проверяем сессию, null = не вошли
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  const setTab = (t: TabId) => {
    setTabState(t)
    history.replaceState(null, '', `#${t}`)
  }

  useEffect(() => subscribe(() => {
    setVersion((v) => v + 1)
    const ld = getLastDeleted()
    if (ld && ld.at !== lastSeenDeleteRef.current) {
      lastSeenDeleteRef.current = ld.at
      setSnack(ld)
    }
  }), [])

  // авто-скрытие снэк-бара
  useEffect(() => {
    if (!snack) return
    const t = setTimeout(() => setSnack(null), 6000)
    return () => clearTimeout(t)
  }, [snack])

  // автовход на dev-сервере тестовой учёткой из .env.local (в репозиторий не попадает)
  useEffect(() => {
    if (import.meta.env.DEV && import.meta.env.VITE_TEST_EMAIL && import.meta.env.VITE_TEST_PASSWORD) {
      signInWithPassword(import.meta.env.VITE_TEST_EMAIL, import.meta.env.VITE_TEST_PASSWORD)
    }
  }, [])

  useEffect(() => {
    let mounted = true
    getSession().then((s) => mounted && setSession(s))
    const unsub = onAuthChange((s) => setSession(s))
    return () => {
      mounted = false
      unsub()
    }
  }, [])

  useEffect(() => {
    if (session) void loadAll()
  }, [session?.user.id])

  // обнаружение новой версии PWA
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) setUpdateReady(true)
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) setUpdateReady(true)
        })
      })
    }).catch(() => {})
  }, [])

  const applyUpdate = async () => {
    const reg = await navigator.serviceWorker.getRegistration()
    reg?.waiting?.postMessage({ type: 'SKIP_WAITING' })
    location.reload()
  }

  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash.replace('#', '')
      if (TABS.some((t) => t.id === h)) setTabState(h as TabId)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  if (session === undefined) {
    return <div className="auth-wrap"><p className="hint" style={{ textAlign: 'center' }}>Загрузка…</p></div>
  }

  if (session === null) {
    return <AuthScreen />
  }

  const save = getSaveState()

  return (
    <>
      <div className="app">
        <header className="header">
          <div className="header-title">💍 Свадьба</div>
          <div className="header-right">
            <div className={`save-badge save-${save}`}>{SAVE_LABELS[save]}</div>
            {/* центр экспорта: печать, PDF и Excel — в одном месте */}
            <div className="export-wrap">
              <button
                className="logout-btn"
                title="Печать, PDF и Excel"
                onClick={() => setExportOpen((o) => !o)}
              >⤓</button>
              {exportOpen && (
                <div className="export-menu" onMouseLeave={() => setExportOpen(false)}>
                  <button onClick={() => { setExportOpen(false); exportExcel() }}>⬇ Excel: гости, смета, тайминг</button>
                  <button onClick={() => { setExportOpen(false); setShowPrint(true) }}>🖨 Смета и тайминг (PDF)</button>
                  <button onClick={() => { setExportOpen(false); setShowMenuCards(true) }}>🍽 Меню-карточки гостей</button>
                  <button onClick={() => { setExportOpen(false); setShowSeating(true) }}>🪑 Схема рассадки</button>
                </div>
              )}
            </div>
            <button className="logout-btn" title="История изменений" onClick={() => setHistoryOpen(true)}>🕘</button>
            <button className="logout-btn" title="Выйти" onClick={() => void signOutAndReset()}>⎋</button>
          </div>
        </header>

        <main className="content">
          {tab === 'dash' && <DashboardTab onGo={(t, preset) => { setGuestsPreset(preset ?? 'all'); setTab(t) }} />}
          {tab === 'guests' && <GuestsTab presetStage={guestsPreset} />}
          {tab === 'menu' && <MenuTab />}
          {tab === 'seating' && <SeatingTab />}
          {tab === 'budget' && <BudgetTab />}
          {tab === 'timeline' && <TimelineTab />}
          {tab === 'tasks' && <TasksTab />}
        </main>

        {updateReady && (
          <div className="update-banner">
            <span>Доступна новая версия приложения</span>
            <button className="btn" onClick={() => void applyUpdate()}>Обновить</button>
          </div>
        )}

        {snack && (
          <div className="snackbar" key={snack.at}>
            <div className="snack-text">Удалено: {rowLabel(snack.row)}</div>
            <button
              className="snack-undo"
              onClick={() => {
                undoDelete()
                setSnack(null)
              }}
            >
              Вернуть
            </button>
            <div className="snack-timer" />
          </div>
        )}

        <nav className="tabbar">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              <span className="tab-icon">{t.icon}</span>
              {t.label}
            </button>
          ))}
        </nav>
      </div>

      {showPrint && <PrintSheet onClose={() => setShowPrint(false)} />}
      {showMenuCards && <PrintMenuCards onClose={() => setShowMenuCards(false)} />}
      {showSeating && <PrintSeating onClose={() => setShowSeating(false)} />}
      {historyOpen && <HistoryPanel onClose={() => setHistoryOpen(false)} />}
    </>
  )
}
