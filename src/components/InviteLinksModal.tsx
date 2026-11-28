import { useMemo, useState } from 'react'
import { inviteStage, inviteUrl, STAGE_LABELS, type InviteStage } from '../lib/invite'
import type { Guest } from '../lib/db'

interface Props {
  guests: Guest[]
  onMarkSentToken: (token: string) => void
  onClose: () => void
}

/** Один пункт списка = одна ссылка (вся семья целиком), а не каждый член по отдельности */
interface LinkGroup {
  token: string
  names: string[]
  stage: InviteStage
  sent: boolean
}

export function InviteLinksModal({ guests, onMarkSentToken, onClose }: Props) {
  const [onlyUnsent, setOnlyUnsent] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)

  const groups = useMemo<LinkGroup[]>(() => {
    const map = new Map<string, LinkGroup>()
    for (const g of guests) {
      if (!g.name) continue
      const cur = map.get(g.rsvp_token)
      if (cur) {
        cur.names.push(g.name)
        if (g.invite_sent_at) cur.sent = true
      } else {
        map.set(g.rsvp_token, {
          token: g.rsvp_token,
          names: [g.name],
          stage: inviteStage(g),
          sent: !!g.invite_sent_at,
        })
      }
    }
    return [...map.values()].map((x) => ({
      ...x,
      names: [...x.names].sort((a, b) => a.localeCompare(b, 'ru')),
    }))
  }, [guests])

  const list = groups.filter((x) => !onlyUnsent || !x.sent)

  const flash = (id: string) => {
    setCopied(id)
    setTimeout(() => setCopied(null), 1500)
  }

  const copyOne = (g: LinkGroup) => {
    void navigator.clipboard.writeText(inviteUrl({ rsvp_token: g.token }))
    onMarkSentToken(g.token)
    flash(g.token)
  }

  const copyAll = () => {
    const text = list.map((g) => `${g.names.join(' и ')} — ${inviteUrl({ rsvp_token: g.token })}`).join('\n')
    void navigator.clipboard.writeText(text)
    list.forEach((g) => onMarkSentToken(g.token))
    flash('__all__')
  }

  return (
    <div className="history-overlay" onClick={onClose}>
      <div className="history-panel" onClick={(e) => e.stopPropagation()}>
        <div className="history-head">
          <h2>Ссылки-приглашения</h2>
          <button className="icon-btn" onClick={onClose}>✕</button>
        </div>
        <p className="hint">
          Отправляйте ссылку каждому гостю лично в мессенджер — по ней он откроет приглашение
          и заполнит анкету. Скопированные помечаются как «отправлено». У семьи одна ссылка на всех.
        </p>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={onlyUnsent}
            onChange={(e) => setOnlyUnsent(e.target.checked)}
          />
          Только ещё не отправленные
        </label>
        <button className="btn block" onClick={copyAll} disabled={list.length === 0}>
          {copied === '__all__' ? '✓ Все ссылки скопированы' : `Скопировать все (${list.length})`}
        </button>
        {list.map((g) => (
          <div className="invite-row" key={g.token}>
            <div className="invite-row-main">
              <b>{g.names.join(', ')}</b>
              <span className={`badge stage-${g.stage}`}>{STAGE_LABELS[g.stage]}</span>
            </div>
            <button className="btn secondary small" onClick={() => copyOne(g)}>
              {copied === g.token ? '✓' : 'Копировать'}
            </button>
          </div>
        ))}
        {list.length === 0 && <p className="hint">Все приглашения отправлены 🎉</p>}
      </div>
    </div>
  )
}
