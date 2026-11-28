import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useSyncExternalStore } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SeatingTab } from './SeatingTab'
import type { Guest, TableRow } from '../lib/db'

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
  return <SeatingTab />
}

function seedTable(over: Partial<TableRow>): TableRow {
  const t: TableRow = {
    id: `t-${Math.random().toString(36).slice(2)}`,
    number: 1,
    title: 'Стол №1',
    capacity: 8,
    ...over,
  }
  store.tables.push(t)
  return t
}

function seedGuest(over: Partial<Guest>): Guest {
  const g: Guest = {
    id: `g-${Math.random().toString(36).slice(2)}`,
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
})

afterEach(() => { cleanup(); listeners.clear() })

describe('SeatingTab: столы', () => {
  it('«+ Стол» нумерует столы по порядку', () => {
    seedTable({ number: 1, title: 'Стол №1' })
    render(<TestHost />)
    fireEvent.click(screen.getByText('+ Стол'))
    expect(store.tables).toHaveLength(2)
    expect((store.tables[1] as TableRow).number).toBe(2)
    expect((store.tables[1] as TableRow).title).toBe('Стол №2')
  })

  it('переименование стола сохраняется', () => {
    const t = seedTable({})
    render(<TestHost />)
    const input = screen.getByPlaceholderText('Название стола') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'Стол молодых' } })
    expect((store.tables as TableRow[]).find((x) => x.id === t.id)?.title).toBe('Стол молодых')
  })

  it('вместимость: валидное число коммитится сразу', () => {
    const t = seedTable({ capacity: 8 })
    render(<TestHost />)
    const input = screen.getByLabelText(/макс. мест/i) as HTMLInputElement
    fireEvent.change(input, { target: { value: '12' } })
    expect((store.tables as TableRow[]).find((x) => x.id === t.id)?.capacity).toBe(12)
  })

  it('вместимость: пустое поле НЕ сбрасывает значение в 1', () => {
    const t = seedTable({ capacity: 8 })
    render(<TestHost />)
    const input = screen.getByLabelText(/макс. мест/i) as HTMLInputElement
    // пользователь стёр поле, чтобы набрать новое число
    fireEvent.change(input, { target: { value: '' } })
    expect((store.tables as TableRow[]).find((x) => x.id === t.id)?.capacity).toBe(8)
    // набор нового числа работает
    fireEvent.change(input, { target: { value: '4' } })
    expect((store.tables as TableRow[]).find((x) => x.id === t.id)?.capacity).toBe(4)
  })

  it('вместимость: мусор при потере фокуса откатывается к прежнему значению', () => {
    const t = seedTable({ capacity: 8 })
    render(<TestHost />)
    const input = screen.getByLabelText(/макс. мест/i) as HTMLInputElement
    fireEvent.change(input, { target: { value: 'abc' } })
    fireEvent.blur(input)
    expect((input as HTMLInputElement).value).toBe('8')
    expect((store.tables as TableRow[]).find((x) => x.id === t.id)?.capacity).toBe(8)
  })

  it('удаление стола', () => {
    const t = seedTable({})
    render(<TestHost />)
    fireEvent.click(screen.getAllByTitle('Удалить стол')[0])
    expect((store.tables as TableRow[]).find((x) => x.id === t.id)).toBeUndefined()
  })
})

describe('SeatingTab: рассадка (тап-режим)', () => {
  it('тап по гостю → тап по столу = гость посажен', () => {
    const t = seedTable({})
    const g = seedGuest({ name: 'Иванов Иван' })
    render(<TestHost />)

    fireEvent.click(screen.getByText('Иванов Иван'))
    fireEvent.click(screen.getByDisplayValue('Стол №1').closest('.table-drop') as HTMLElement)

    expect((store.guests as Guest[]).find((x) => x.id === g.id)?.table_id).toBe(t.id)
  })

  it('«×» на посаженном госте возвращает его в «Без стола»', () => {
    const t = seedTable({})
    const g = seedGuest({ name: 'Иванов Иван', table_id: t.id })
    render(<TestHost />)

    const chip = screen.getByText('Иванов Иван')
    fireEvent.click(chip.querySelector('.chip-x') as HTMLElement)

    expect((store.guests as Guest[]).find((x) => x.id === g.id)?.table_id).toBeNull()
  })

  it('счётчик «занято N/M» и красный бейдж при переполнении', () => {
    const t = seedTable({ capacity: 1 })
    seedGuest({ name: 'Иванов Иван', table_id: t.id })
    render(<TestHost />)

    expect(screen.getByText('занято 1/1')).toBeTruthy()
    // перезаполняемость подсвечена красным — бейдж с классом badge red
    const badge = screen.getByText('занято 1/1') as HTMLElement
    expect(badge.className).toContain('red')
  })

  it('семья из двух человек занимает два места', () => {
    const t = seedTable({ capacity: 2 })
    const token = 'fam-1'
    seedGuest({ name: 'Иванов Иван', table_id: t.id, rsvp_token: token })
    seedGuest({ name: 'Иванова Мария', table_id: t.id, rsvp_token: token })
    render(<TestHost />)

    expect(screen.getByText('занято 2/2')).toBeTruthy()
  })

  it('посадка члена семьи НЕ двигает остальных (каждый независим)', () => {
    const t = seedTable({ capacity: 4 })
    const token = 'fam-1'
    const head = seedGuest({ name: 'Иванов Иван', rsvp_token: token })
    const wife = seedGuest({ name: 'Иванова Мария', rsvp_token: token })
    render(<TestHost />)

    fireEvent.click(screen.getByText('Иванов Иван'))
    fireEvent.click(screen.getByDisplayValue('Стол №1').closest('.table-drop') as HTMLElement)

    const headNow = (store.guests as Guest[]).find((g) => g.id === head.id)
    const wifeNow = (store.guests as Guest[]).find((g) => g.id === wife.id)
    expect(headNow?.table_id).toBe(t.id)
    expect(headNow?.seat).toBe(0)
    // жена осталась без стола
    expect(wifeNow?.table_id).toBeNull()
    expect(wifeNow?.seat).toBeNull()
    expect(screen.getByText('занято 1/4')).toBeTruthy()
  })

  it('«×» убирает из-за стола только этого гостя', () => {
    const t = seedTable({ capacity: 4 })
    const token = 'fam-1'
    seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0, rsvp_token: token })
    const wife = seedGuest({ name: 'Иванова Мария', table_id: t.id, seat: 1, rsvp_token: token })
    render(<TestHost />)

    const chip = screen.getByText('Иванов Иван')
    fireEvent.click(chip.querySelector('.chip-x') as HTMLElement)

    const wifeNow = (store.guests as Guest[]).find((g) => g.id === wife.id)
    expect(wifeNow?.table_id).toBe(t.id)
    expect(wifeNow?.seat).toBe(1)
  })

  it('посадка назначает места по кругу: seat 0 и 1', () => {
    const t = seedTable({ capacity: 6 })
    seedGuest({ name: 'Иванов Иван' })
    seedGuest({ name: 'Иванова Мария' })
    render(<TestHost />)

    fireEvent.click(screen.getByText('Иванов Иван'))
    fireEvent.click(screen.getByDisplayValue('Стол №1').closest('.table-drop') as HTMLElement)
    fireEvent.click(screen.getByText('Иванова Мария'))
    fireEvent.click(screen.getByDisplayValue('Стол №1').closest('.table-drop') as HTMLElement)

    const seats = (store.guests as Guest[])
      .filter((g) => g.table_id === t.id)
      .map((g) => g.seat)
      .sort()
    expect(seats).toEqual([0, 1])
  })

  it('клик по занятому месту при выбранном госте меняет их местами', () => {
    const t = seedTable({ capacity: 6 })
    const a = seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0 })
    const b = seedGuest({ name: 'Иванова Мария', table_id: t.id, seat: 1 })
    render(<TestHost />)

    // выбираем Ивана, затем кликаем по чипу Марии (занятое место 1)
    fireEvent.click(screen.getByText('Иванов Иван'))
    fireEvent.click(screen.getByText('Иванова Мария'))

    expect((store.guests as Guest[]).find((g) => g.id === a.id)?.seat).toBe(1)
    expect((store.guests as Guest[]).find((g) => g.id === b.id)?.seat).toBe(0)
  })

  it('клик по свободному месту пересаживает выбранного гостя туда', () => {
    const t = seedTable({ capacity: 6 })
    const a = seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0 })
    render(<TestHost />)

    fireEvent.click(screen.getByText('Иванов Иван'))
    // пустое место №3 (индекс 2) — кнопка с текстом «3»
    fireEvent.click(screen.getByText('3', { selector: '.seat-slot' }))

    expect((store.guests as Guest[]).find((g) => g.id === a.id)?.seat).toBe(2)
  })

  it('за ПОЛНЫЙ стол посадить нового гостя нельзя', () => {
    const t = seedTable({ capacity: 1 })
    seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0 })
    const b = seedGuest({ name: 'Петров Пётр' })
    render(<TestHost />)

    fireEvent.click(screen.getByText('Петров Пётр'))
    fireEvent.click(screen.getByDisplayValue('Стол №1').closest('.table-drop') as HTMLElement)

    const bNow = (store.guests as Guest[]).find((g) => g.id === b.id)
    expect(bNow?.table_id).toBeNull()
    expect(screen.getByText('занято 1/1')).toBeTruthy()
  })

  it('полный стол закрыт для чужих: ни через стол, ни через «обмен» местом', () => {
    const t = seedTable({ capacity: 2 })
    const a = seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0 })
    seedGuest({ name: 'Иванова Мария', table_id: t.id, seat: 1 })
    const c = seedGuest({ name: 'Петров Пётр' })
    render(<TestHost />)

    // кидаем на стол — отказ
    fireEvent.click(screen.getByText('Петров Пётр'))
    fireEvent.click(screen.getByDisplayValue('Стол №1').closest('.table-drop') as HTMLElement)
    expect((store.guests as Guest[]).find((g) => g.id === c.id)?.table_id).toBeNull()

    // клик по занятому месту при выбранном чужаке — тоже отказ, Иван на месте
    fireEvent.click(screen.getByText('Петров Пётр'))
    fireEvent.click(screen.getByText('Иванов Иван'))
    expect((store.guests as Guest[]).find((g) => g.id === c.id)?.table_id).toBeNull()
    expect((store.guests as Guest[]).find((g) => g.id === a.id)?.table_id).toBe(t.id)
    expect((store.guests as Guest[]).find((g) => g.id === a.id)?.seat).toBe(0)
    expect(screen.getByText('занято 2/2')).toBeTruthy()
  })

  it('обмен местами внутри стола работает даже при полном столе', () => {
    const t = seedTable({ capacity: 2 })
    const a = seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0 })
    const b = seedGuest({ name: 'Иванова Мария', table_id: t.id, seat: 1 })
    render(<TestHost />)

    fireEvent.click(screen.getByText('Иванов Иван'))
    fireEvent.click(screen.getByText('Иванова Мария'))

    expect((store.guests as Guest[]).find((g) => g.id === a.id)?.seat).toBe(1)
    expect((store.guests as Guest[]).find((g) => g.id === b.id)?.seat).toBe(0)
  })

  it('починка данных: два гостя с одним местом расходятся по свободным', async () => {
    const t = seedTable({ capacity: 4 })
    seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0 })
    seedGuest({ name: 'Иванова Мария', table_id: t.id, seat: 0 }) // дубликат из старых данных
    render(<TestHost />)

    await waitFor(() => {
      const seats = (store.guests as Guest[])
        .filter((g) => g.table_id === t.id)
        .map((g) => g.seat)
        .sort()
      expect(seats).toEqual([0, 1])
    })
  })

  it('починка данных: сидящий гость без места получает свободное', async () => {
    const t = seedTable({ capacity: 4 })
    const a = seedGuest({ name: 'Иванов Иван', table_id: t.id, seat: 0 })
    const b = seedGuest({ name: 'Иванова Мария', table_id: t.id, seat: null })
    render(<TestHost />)

    await waitFor(() => {
      const bNow = (store.guests as Guest[]).find((g) => g.id === b.id)
      expect(bNow?.seat).toBe(1)
    })
    expect((store.guests as Guest[]).find((g) => g.id === a.id)?.seat).toBe(0)
  })
})
