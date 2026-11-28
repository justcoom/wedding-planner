// Чистая логика круглого стола: позиции, свободные места, «кто напротив кого»

export interface Pos {
  /** проценты от размеров контейнера круга */
  x: number
  y: number
}

/** Позиция места i за круглым столом из n мест (0 — сверху, далее по часовой) */
export function seatPos(i: number, n: number): Pos {
  const angle = (i / n) * 2 * Math.PI - Math.PI / 2
  return {
    x: 50 + 42 * Math.cos(angle),
    y: 50 + 42 * Math.sin(angle),
  }
}

/** Сколько мест рисовать: вместимость, но не меньше числа посаженных */
export function seatCount(capacity: number, seatedSeats: number[]): number {
  const maxSeat = seatedSeats.length ? Math.max(...seatedSeats) + 1 : 0
  return Math.max(1, capacity, maxSeat)
}

/** Первый свободный индекс места (ищем в пределах capacity, потом — сверх) */
export function nextFreeSeat(capacity: number, taken: number[]): number {
  const set = new Set(taken)
  for (let i = 0; i < capacity; i++) if (!set.has(i)) return i
  let i = capacity
  while (set.has(i)) i++
  return i
}

/**
 * Кто сидит напротив места i: при чётном числе мест — i + n/2,
 * при нечётном строгого «напротив» нет → null
 */
export function oppositeSeat(i: number, n: number): number | null {
  if (n % 2 !== 0) return null
  return (i + n / 2) % n
}
