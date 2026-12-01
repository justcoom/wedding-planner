import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { GuestsTab } from './GuestsTab'
import type { Guest, TableRow } from '../lib/db'

// In-memory реализация db вместо supabase/localStorage, с эмуляцией подписки App
const { store, listeners } = vi.hoisted(() => ({
  store: { guests: [] as unknown[], tables: [] as unknown[] },
  listeners: new Set<() => void>(),
}))

vi.mock('../lib/db', () => ({
  getRows: (t: string) => (store as Record<string, unknown[]>)[t] ?? [],
  upsertRow: (t: string, row: { id: string }) => {
    const list = ((store as Record<string, unknown[]>)[t] ?? []) as { id: string }[]
    ;(store as Record<string, unknown[]>)[t] = list.some((r) => r.id === row.id)
      ? list.map((r) => (r.id === row.id ? row : r)) // на месте — как в реальном db.ts
      : [...list, row]
    listeners.forEach((f) => f())
  },
  deleteRow: (t: string, id: string) => {
    ;(store as Record<string, unknown[]>)[t] = ((store as Record<string, unknown[]>)[t] ?? []).filter(
      (r) => (r as { id: string }).id !== id
    )
    listeners.forEach((f) => f())
  },
  subscribe: (fn: () => void) => {
    listeners.add(fn)
    return () => listeners.delete(fn)
  },
}))

const clipboardWrite = vi.fn()
vi.spyOn(navigator.clipboard, 'writeText').mockImplementation(clipboardWrite)

// хост, перерисовывающийся при изменениях db — как App в реальном приложении
let version = 0
function TestHost() {
  useSyncExternalStore(
    (cb) => {
      const fn = () => {
        version++
        cb()
      }
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => version
  )
  return <GuestsTab />
}

function seedGuest(over: Partial<Guest>): Guest {
  const g: Guest = {
    id: `id-${Math.random().toString(36).slice(2)}`,
    name: '',
    category: 'local',
    status: 'invited',
    salad: 'мясной',
    main_dish: 'рыба',
    table_id: null,
    seat: null,
    notes: '',
    rsvp_token: `tok-${Math.random().toString(36).slice(2)}`,
    invite_sent_at: null,
    rsvp_will_come: null,
    rsvp_drinks: [],
    rsvp_note: '',
    rsvp_answered_at: null,
    ...over,
  }
  store.guests.push(g)
  return g
}

beforeEach(() => {
  store.guests = []
  store.tables = []
  clipboardWrite.mockClear()
})

afterEach(() => {
  cleanup()
  listeners.clear()
})

describe('GuestsTab: статистика', () => {
  it('считает статусы приглашений', () => {
    seedGuest({ name: 'А', invite_sent_at: '2026-01-01T00:00:00Z' })
    seedGuest({ name: 'Б', invite_sent_at: '2026-01-01T00:00:00Z', rsvp_answered_at: '2026-01-02T00:00:00Z', rsvp_will_come: true })
    seedGuest({ name: 'В', rsvp_answered_at: '2026-01-02T00:00:00Z', rsvp_will_come: false })

    render(<TestHost />)
    const stats = screen.getAllByText(/^\d+$/).map((el) => Number(el.textContent))
    expect(stats).toContain(3) // гостей
    expect(stats).toContain(2) // отправлено
    expect(stats).toContain(2) // ответили
    expect(stats).toContain(1) // придут
    expect(stats).toContain(1) // отказ
  })
})

describe('GuestsTab: семьи', () => {
  it('семья показывается ОДНОЙ карточкой: «+ член семьи» не создаёт отдельную карточку', () => {
    const head = seedGuest({ name: 'Иванов Иван', invite_sent_at: '2026-01-01T00:00:00Z' })
    render(<TestHost />)

    fireEvent.click(screen.getAllByTitle('Добавить члена семьи с этой же ссылкой')[0])

    // в базе по-прежнему две записи, но карточка одна
    expect(store.guests).toHaveLength(2)
    expect(screen.getAllByPlaceholderText('ФИО гостя')).toHaveLength(1)
    expect(screen.getAllByTitle('Общая ссылка-приглашение на всю семью')).toHaveLength(1)
    // у члена семьи наследуются категория, статус и стол главы
    const member = store.guests[1] as Guest
    expect(member.rsvp_token).toBe(head.rsvp_token)
    expect(member.invite_sent_at).toBe(head.invite_sent_at)
    expect(member.category).toBe(head.category)
    expect(member.status).toBe(head.status)
    expect(member.table_id).toBe(head.table_id)
  })

  it('в карточке семьи по строке блюд на каждого члена', () => {
    const head = seedGuest({ name: 'Иванов Иван' })
    seedGuest({ name: 'Иванова Мария', rsvp_token: head.rsvp_token })
    render(<TestHost />)

    // глава без отдельного поля имени + один член семьи с полем имени
    expect(screen.getByPlaceholderText('ФИО члена семьи')).toBeTruthy()
    // каждая строка блюд содержит селект с этой опцией — по одной на члена
    expect(screen.getAllByText('Салат: с креветкой')).toHaveLength(2)
    expect(screen.getAllByText('Горячее: рыба')).toHaveLength(2)
  })

  it('у одиночного гостя строка блюд остаётся в карточке', () => {
    seedGuest({ name: 'Петров Пётр' })
    render(<TestHost />)

    expect(screen.getAllByText('Салат: с креветкой')).toHaveLength(1)
    expect(screen.queryByPlaceholderText('ФИО члена семьи')).toBeNull()
  })

  it('копирование ссылки помечает ВСЮ семью как отправленную', () => {
    seedGuest({ name: 'Иванов Иван' })
    const head = store.guests[0] as Guest
    seedGuest({ name: 'Иванова Мария', rsvp_token: head.rsvp_token })
    seedGuest({ name: 'Петров Пётр' }) // не семья

    render(<TestHost />)
    fireEvent.click(screen.getAllByTitle('Скопировать приглашение текстом со ссылкой')[0])

    const sent = (store.guests as Guest[]).filter((g) => g.invite_sent_at).map((g) => g.name)
    expect(sent).toEqual(['Иванов Иван', 'Иванова Мария'])
    expect(sent).not.toContain('Петров Пётр')
  })

  it('повторное копирование не меняет отметку повторно', () => {
    seedGuest({ name: 'Иванов Иван' })
    render(<TestHost />)
    const btn = screen.getAllByTitle('Скопировать приглашение текстом со ссылкой')[0]

    fireEvent.click(btn)
    const afterFirst = (store.guests as Guest[]).filter((g) => g.invite_sent_at).length
    fireEvent.click(btn)

    expect(afterFirst).toBe(1)
    expect((store.guests as Guest[]).filter((g) => g.invite_sent_at)).toHaveLength(1)
    expect((store.guests as Guest[])[0].invite_sent_at).toBeTruthy()
  })
})

describe('GuestsTab: модалка «Ссылки всем»', () => {
  it('группирует семью в одну ссылку', () => {
    const head = seedGuest({ name: 'Иванов Иван' })
    seedGuest({ name: 'Иванова Мария', rsvp_token: head.rsvp_token })
    seedGuest({ name: 'Петров Пётр' })

    render(<TestHost />)
    fireEvent.click(screen.getByText('🔗 Ссылки всем'))

    expect(screen.getByText('Скопировать все (2)')).toBeTruthy() // 2 ссылки: семья + одиночка
    expect(screen.getByText('Иванов Иван, Иванова Мария')).toBeTruthy()
  })

  it('«Скопировать все» кладёт текст и помечает все семьи отправленными', () => {
    const head = seedGuest({ name: 'Иванов Иван' })
    seedGuest({ name: 'Иванова Мария', rsvp_token: head.rsvp_token })

    render(<TestHost />)
    fireEvent.click(screen.getByText('🔗 Ссылки всем'))
    fireEvent.click(screen.getByText(/Скопировать все/))

    expect(clipboardWrite).toHaveBeenCalledTimes(1)
    const text = clipboardWrite.mock.calls[0][0] as string
    expect(text).toContain('Иванов Иван и Иванова Мария — ')
    expect(text.match(/invite\/\?t=/g)).toHaveLength(1) // одна ссылка на семью
    expect((store.guests as Guest[]).every((g) => g.invite_sent_at)).toBe(true)
  })

  it('фильтр «только не отправленные» скрывает отправленные семьи', () => {
    seedGuest({ name: 'Отправленный', invite_sent_at: '2026-01-01T00:00:00Z' })
    seedGuest({ name: 'Новый' })

    render(<TestHost />)
    fireEvent.click(screen.getByText('🔗 Ссылки всем'))
    expect(screen.getByText('Скопировать все (2)')).toBeTruthy()

    fireEvent.click(screen.getByLabelText(/Только ещё не отправленные/i))
    expect(screen.getByText('Скопировать все (1)')).toBeTruthy()
    expect(screen.getByText('Новый')).toBeTruthy()
    expect(screen.queryByText('Отправленный')).toBeNull()
  })
})

describe('GuestsTab: порядок и сортировка', () => {
  it('по умолчанию гости в порядке добавления, ввод имени не пересортировывает список', () => {
    seedGuest({ name: 'Яковлев Яков' })
    seedGuest({ name: 'Антонов Антон' })
    render(<TestHost />)

    const names = () =>
      (screen.getAllByPlaceholderText('ФИО гостя') as HTMLInputElement[]).map((i) => i.value)
    expect(names()).toEqual(['Яковлев Яков', 'Антонов Антон'])

    // правим имя первой карточки — порядок не должен прыгнуть
    fireEvent.change(screen.getAllByPlaceholderText('ФИО гостя')[0], { target: { value: 'Яковлев Яков Ю.' } })
    expect(names()).toEqual(['Яковлев Яков Ю.', 'Антонов Антон'])
  })

  it('переключатель сортирует по алфавиту и возвращает обратно', () => {
    seedGuest({ name: 'Яковлев Яков' })
    seedGuest({ name: 'Антонов Антон' })
    render(<TestHost />)

    const names = () =>
      (screen.getAllByPlaceholderText('ФИО гостя') as HTMLInputElement[]).map((i) => i.value)

    // кнопка показывает ТЕКУЩИЙ режим; клик переключает на другой
    fireEvent.click(screen.getByText('↕ Как добавлены')) // → по алфавиту
    expect(names()).toEqual(['Антонов Антон', 'Яковлев Яков'])

    fireEvent.click(screen.getByText('↕ По алфавиту')) // → как добавлены
    expect(names()).toEqual(['Яковлев Яков', 'Антонов Антон'])
  })
})

describe('GuestsTab: удаление', () => {
  it('удаление члена семьи (🗑 в его строке) не трогает остальных', () => {
    const head = seedGuest({ name: 'Иванов Иван' })
    seedGuest({ name: 'Иванова Мария', rsvp_token: head.rsvp_token })

    render(<TestHost />)
    fireEvent.click(screen.getAllByTitle('Удалить члена семьи')[0])

    expect(store.guests).toHaveLength(1)
    expect((store.guests[0] as Guest).name).toBe('Иванов Иван')
    expect(screen.queryByTitle('Общая ссылка-приглашение на всю семью')).toBeNull()
  })

  it('удаление карточки семьи удаляет всех её членов', () => {
    const head = seedGuest({ name: 'Иванов Иван' })
    seedGuest({ name: 'Иванова Мария', rsvp_token: head.rsvp_token })
    seedGuest({ name: 'Петров Пётр' })

    render(<TestHost />)
    // первая карточка — семья Ивановых
    fireEvent.click(screen.getAllByTitle('Удалить семью целиком')[0])

    const names = (store.guests as Guest[]).map((g) => g.name)
    expect(names).toEqual(['Петров Пётр'])
  })
})
