import { describe, expect, it } from 'vitest'
import { calendarDays, parseNames, timeUntil, timingIcon } from './logic'

describe('parseNames', () => {
  it('убирает слово «Свадьба»', () => {
    expect(parseNames('Свадьба Кирилла и Ульяны')).toBe('Кирилла и Ульяны')
  })

  it('возвращает как есть, если префикса нет', () => {
    expect(parseNames('Кирилл и Ульяна')).toBe('Кирилл и Ульяна')
  })

  it('не падает на пустой строке', () => {
    expect(parseNames('')).toBe('')
  })
})

describe('calendarDays', () => {
  it('возвращает 3 дня: вчера / событие / завтра', () => {
    const days = calendarDays('2026-08-15')
    expect(days).toHaveLength(3)
    expect(days[1].main).toBe(true)
    expect(days[1].num).toBe(15)
    expect(days[1].mon).toBe('августа')
    expect(days[0].num).toBe(14)
    expect(days[2].num).toBe(16)
    expect(days.every((d) => d.main === (d.num === 15))).toBe(true)
  })

  it('пустая дата — пустой календарь', () => {
    expect(calendarDays('')).toEqual([])
  })

  it('мусорная дата — пустой календарь', () => {
    expect(calendarDays('не-дата')).toEqual([])
  })
})

describe('timingIcon', () => {
  it('церемония → кольца', () => {
    expect(timingIcon('Церемония')).toContain('sketch-rings.png')
  })

  it('банкет → тарелка', () => {
    expect(timingIcon('Посадка гостей. ТОСТ')).toContain('sketch-plate.png')
    expect(timingIcon('Сбор гостей, фуршет')).toContain('sketch-heart.png')
  })

  it('торт → торт', () => {
    expect(timingIcon('Торт')).toContain('sketch-cake.png')
  })

  it('всё остальное → сердце', () => {
    expect(timingIcon('Финал')).toContain('sketch-heart.png')
  })
})

describe('timeUntil', () => {
  const now = new Date('2026-08-14T12:00:00').getTime()

  it('считает дни/часы/минуты/секунды', () => {
    const t = timeUntil('2026-08-15', '15:00', now)
    expect(t).toEqual({ days: 1, hours: 3, minutes: 0, seconds: 0 })
  })

  it('в прошлом — нули, без отрицательных', () => {
    const t = timeUntil('2026-08-01', '15:00', now)
    expect(t).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 })
  })

  it('пустая дата → null', () => {
    expect(timeUntil('', '15:00', now)).toBeNull()
  })
})
