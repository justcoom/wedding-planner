import type { EventInfo } from './types'

const BASE = import.meta.env.BASE_URL

/** «Свадьба Кирилла и Ульяны» → «Кирилл и Ульяна» */
export function parseNames(eventName: string): string {
  return eventName.replace(/^Свадьба\s+/i, '').trim() || eventName
}

/** Три дня календаря: до, событие, после */
export function calendarDays(dateStr: string): { dw: string; num: number; mon: string; main: boolean }[] {
  if (!dateStr) return []
  const fmt = (d: Date) => ({
    dw: d.toLocaleDateString('ru-RU', { weekday: 'short' }).toUpperCase(),
    num: d.getDate(),
    // родительный падеж («августа», как в макете) — только через формат с днём
    mon: d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }).replace(/^\d+\s*/, '').toLowerCase(),
  })
  const d = new Date(dateStr + 'T12:00:00')
  if (Number.isNaN(d.getTime())) return []
  return [
    { ...fmt(new Date(d.getTime() - 86400000)), main: false },
    { ...fmt(d), main: true },
    { ...fmt(new Date(d.getTime() + 86400000)), main: false },
  ]
}

/** Иконка тайминга по смыслу пункта */
export function timingIcon(action: string): string {
  const a = action.toLowerCase()
  if (/сбор|финал|заверш|окончан/.test(a)) return `${BASE}invite/sketch-heart.png`
  if (/торт|десерт/.test(a)) return `${BASE}invite/sketch-cake.png`
  if (/банкет|посадка|ужин/.test(a)) return `${BASE}invite/sketch-plate.png`
  if (/церемон|венчан/.test(a)) return `${BASE}invite/sketch-rings.png`
  return `${BASE}invite/sketch-heart.png`
}

/** Разница до события; время берём из первого пункта тайминга (сбор гостей) */
export function timeUntil(dateStr: string, timeStr: string, now: number) {
  if (!dateStr) return null
  const target = new Date(`${dateStr}T${timeStr || '15:00'}:00`).getTime()
  if (Number.isNaN(target)) return null
  const diff = Math.max(0, target - now)
  return {
    days: Math.floor(diff / 86400000),
    hours: Math.floor((diff / 3600000) % 24),
    minutes: Math.floor((diff / 60000) % 60),
    seconds: Math.floor((diff / 1000) % 60),
  }
}

export type { EventInfo }
