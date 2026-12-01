import type { Guest } from './db'

/** Этап приглашения гостя — для бейджей и сводки */
export type InviteStage = 'none' | 'sent' | 'answered' | 'coming' | 'declined'

/** Персональная ссылка-приглашение гостя */
export function inviteUrl(g: Pick<Guest, 'rsvp_token'>): string {
  return `${location.origin}${import.meta.env.BASE_URL}invite/?t=${g.rsvp_token}`
}

export function inviteStage(g: Guest): InviteStage {
  if (g.rsvp_will_come === false) return 'declined'
  if (g.rsvp_will_come === true) return 'coming'
  if (g.rsvp_answered_at) return 'answered'
  if (g.invite_sent_at) return 'sent'
  return 'none'
}

export const STAGE_LABELS: Record<InviteStage, string> = {
  none: 'не отправлено',
  sent: 'отправлено',
  answered: 'ответил',
  coming: 'придёт',
  declined: 'отказ',
}

/** Универсальный текст к персональной ссылке: и для отправки, и для напоминания */
export function reminderText(names: string[], url: string): string {
  const who = names.filter(Boolean).join(' и ') || 'друзья'
  return (
    `${who}, привет! 💐 Делимся с вами приглашением на нашу свадьбу.\n` +
    `Оно персональное — открывается только по вашей ссылке:\n${url}\n` +
    `Пожалуйста, откройте с телефона и ответьте нам 🙏`
  )
}
