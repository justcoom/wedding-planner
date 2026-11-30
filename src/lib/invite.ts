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

/** Готовый текст напоминания для копирования в WhatsApp/Telegram */
export function reminderText(names: string[], url: string, deadline?: string): string {
  const who = names.filter(Boolean).join(' и ') || 'друзья'
  const when = deadline ? ` до ${deadline}` : ' как можно скорее'
  return (
    `${who}, привет! 💐 Мы готовимся к свадьбе и очень ждём вас.\n` +
    `Пожалуйста, ответьте на приглашение${when} — вот ваша персональная ссылка:\n${url}\n` +
    `Загляните и отметьтесь 🙏`
  )
}
