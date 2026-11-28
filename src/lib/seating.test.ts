import { describe, expect, it } from 'vitest'
import { nextFreeSeat, oppositeSeat, seatCount, seatPos } from './seating'

describe('seatPos: позиции за круглым столом', () => {
  it('место 0 из 4 — сверху по центру', () => {
    const p = seatPos(0, 4)
    expect(p.x).toBeCloseTo(50)
    expect(p.y).toBeCloseTo(8)
  })

  it('место 1 из 4 — справа, место 3 — слева', () => {
    const right = seatPos(1, 4)
    expect(right.x).toBeCloseTo(92)
    expect(right.y).toBeCloseTo(50)
    const left = seatPos(3, 4)
    expect(left.x).toBeCloseTo(8)
    expect(left.y).toBeCloseTo(50)
  })

  it('все места уникальны и лежат на окружности', () => {
    const pts = Array.from({ length: 6 }, (_, i) => seatPos(i, 6))
    const keys = new Set(pts.map((p) => `${p.x},${p.y}`))
    expect(keys.size).toBe(6)
    for (const p of pts) {
      const r = Math.hypot(p.x - 50, p.y - 50)
      expect(r).toBeCloseTo(42)
    }
  })
})

describe('seatCount: сколько мест рисовать', () => {
  it('по вместимости, если все посаженные имеют места', () => {
    expect(seatCount(8, [0, 1])).toBe(8)
  })

  it('но не меньше занятых мест (места сверх вместимости не теряются)', () => {
    expect(seatCount(2, [0, 5])).toBe(6)
  })

  it('минимум 1 место у пустого стола', () => {
    expect(seatCount(0, [])).toBe(1)
  })
})

describe('nextFreeSeat: первое свободное место', () => {
  it('ищет дырку в пределах вместимости', () => {
    expect(nextFreeSeat(8, [0, 1, 3])).toBe(2)
  })

  it('все места подряд заняты — берёт следующее', () => {
    expect(nextFreeSeat(3, [0, 1, 2])).toBe(3)
  })

  it('пустой стол — место 0', () => {
    expect(nextFreeSeat(8, [])).toBe(0)
  })
})

describe('oppositeSeat: кто напротив кого', () => {
  it('при чётном числе мест — диаметрально противоположное', () => {
    expect(oppositeSeat(0, 4)).toBe(2)
    expect(oppositeSeat(1, 4)).toBe(3)
    expect(oppositeSeat(3, 4)).toBe(1)
    expect(oppositeSeat(0, 6)).toBe(3)
  })

  it('при нечётном числе мест строгого «напротив» нет', () => {
    expect(oppositeSeat(1, 5)).toBeNull()
  })
})
