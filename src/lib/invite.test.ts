import { describe, expect, it } from 'vitest'
import { inviteStage, inviteUrl, STAGE_LABELS } from './invite'
import type { Guest } from './db'

const base: Guest = {
  id: 'g1',
  name: 'Иван',
  category: 'local',
  status: 'invited',
  salad: 'мясной',
  main_dish: 'рыба',
  table_id: null,
  seat: null,
  notes: '',
  rsvp_token: 'tok-1',
  invite_sent_at: null,
  rsvp_will_come: null,
  rsvp_drinks: [],
  rsvp_note: '',
  rsvp_answered_at: null,
}

const withOver = (over: Partial<Guest>): Guest => ({ ...base, ...over })

describe('inviteStage', () => {
  it('не отправлено', () => {
    expect(inviteStage(base)).toBe('none')
  })

  it('отправлено', () => {
    expect(inviteStage(withOver({ invite_sent_at: '2026-01-01T00:00:00Z' }))).toBe('sent')
  })

  it('ответил, но без решения', () => {
    expect(inviteStage(withOver({ rsvp_answered_at: '2026-01-02T00:00:00Z' }))).toBe('answered')
  })

  it('придёт — сильнее, чем «ответил»', () => {
    expect(
      inviteStage(withOver({ rsvp_answered_at: '2026-01-02T00:00:00Z', rsvp_will_come: true }))
    ).toBe('coming')
  })

  it('отказ — сильнее всего', () => {
    expect(
      inviteStage(withOver({ rsvp_answered_at: '2026-01-02T00:00:00Z', rsvp_will_come: false }))
    ).toBe('declined')
  })

  it('все этапы имеют русскую подпись', () => {
    const stages = ['none', 'sent', 'answered', 'coming', 'declined'] as const
    for (const s of stages) expect(STAGE_LABELS[s]).toBeTruthy()
  })
})

describe('inviteUrl', () => {
  it('содержит токен гостя', () => {
    const url = inviteUrl({ rsvp_token: 'abc-123' })
    expect(url).toContain('/invite/?t=abc-123')
    expect(url.startsWith('http')).toBe(true)
  })
})
