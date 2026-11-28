import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createClient } from '@supabase/supabase-js'
import { calendarDays, parseNames, timeUntil, timingIcon } from './logic'
import type { EventInfo } from './types'

const supabase = createClient(
  'https://tleqgsxnazcoefskdthm.supabase.co',
  'sb_publishable_lKaABnPg2lY-NpBc3wlzUQ_G2cyPOhG'
)

const DRINKS = ['шампанское', 'вино белое', 'вино красное', 'виски', 'самогон/водка', 'безалкогольные напитки']

// дедлайн анкеты — поменяйте при необходимости
const RSVP_DEADLINE = 'до 1 июля'

// Тайминг для приглашения — общая канва дня (в планировщике тайминг подробнее,
// но гостей мы не грузим деталями). Время первого пункта = начало сбора.
const INVITE_TIMING = [
  { time: '15:00', action: 'Сбор гостей, фуршет' },
  { time: '16:00', action: 'Торжественная церемония' },
  { time: '17:00', action: 'Начало банкета' },
  { time: '22:00', action: 'Торт' },
  { time: '23:00', action: 'Финал' },
]

// фото-заглушки с макета — замените на свои в public/invite/
const BASE = import.meta.env.BASE_URL

interface Invitation {
  guest_names: string[] | null
  will_come: boolean | null
  drinks: string[] | null
  note: string | null
  answered_at: string | null
}

function useCountdown(dateStr: string, timeStr: string) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return useMemo(() => timeUntil(dateStr, timeStr, now), [dateStr, timeStr, now])
}

// появление секций при скролле (перезапуск после открытия конверта
// и после загрузки события — тайминг появляется асинхронно)
function useReveal(active: boolean, dep?: unknown) {
  useEffect(() => {
    if (!active) return
    const els = document.querySelectorAll('.reveal:not(.vis), .tm-anim:not(.vis)')
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && e.target.classList.add('vis')),
      { threshold: 0.12 }
    )
    els.forEach((el) => io.observe(el))
    // видимый без скролла контент — сразу показать
    els.forEach((el) => {
      const r = el.getBoundingClientRect()
      if (r.top < window.innerHeight * 0.9) el.classList.add('vis')
    })
    return () => io.disconnect()
  }, [active, dep])
}

// цветок движется по S-линии тайминга вслед за скроллом пользователя
function useTimingFlower(
  active: boolean,
  sectionRef: React.RefObject<HTMLElement | null>,
  pathRef: React.RefObject<SVGPathElement | null>,
  flowerRef: React.RefObject<HTMLImageElement | null>,
  dep?: unknown,
) {
  useEffect(() => {
    if (!active) return
    const section = sectionRef.current
    const path = pathRef.current
    const flower = flowerRef.current
    if (!section || !path || !flower) return
    let raf = 0
    const update = () => {
      raf = 0
      const svg = path.ownerSVGElement
      if (!svg) return
      const rect = section.getBoundingClientRect()
      const svgTop = svg.getBoundingClientRect().top - rect.top
      const vh = window.innerHeight
      // 0 — когда секция вошла снизу; множитель 1.15 + easing = цветок не «бежит» вперёд
      const raw = Math.min(1, Math.max(0, (vh * 0.85 - rect.top) / (rect.height * 1.15)))
      const progress = raw * raw * (3 - 2 * raw) // smoothstep
      const pt = path.getPointAtLength(progress * path.getTotalLength())
      // viewBox растянут непропорционально — переводим координаты пути в пиксели
      const vb = svg.viewBox.baseVal
      const sx = svg.clientWidth / vb.width
      const sy = svg.clientHeight / vb.height
      flower.style.left = `${pt.x * sx}px`
      flower.style.top = `${svgTop + pt.y * sy}px`
      flower.style.opacity = '1'
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [active, dep])
}

export default function InviteApp() {
  const token = new URLSearchParams(window.location.search).get('t')
  const [opened, setOpened] = useState(() => sessionStorage.getItem('wp_inv_opened') === '1')
  const [opening, setOpening] = useState(false)
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [event, setEvent] = useState<EventInfo | null>(null)
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const [willCome, setWillCome] = useState<boolean | null>(null)
  const [drinks, setDrinks] = useState<string[]>([])
  const [note, setNote] = useState('')

  useReveal(opened, event)

  const timingRef = useRef<HTMLElement | null>(null)
  const curveRef = useRef<SVGPathElement | null>(null)
  const flowerRef = useRef<HTMLImageElement | null>(null)
  useTimingFlower(opened, timingRef, curveRef, flowerRef, event)

  useEffect(() => {
    if (!token) {
      setNotFound(true)
      return
    }
    supabase.rpc('get_invitation', { p_token: token }).then(({ data }) => {
      if (!data || (Array.isArray(data) && data.length === 0)) {
        setNotFound(true)
        return
      }
      const inv = (Array.isArray(data) ? data[0] : data) as Invitation
      setInvitation(inv)
      if (inv.will_come !== null) setWillCome(inv.will_come)
      setDrinks(inv.drinks ?? [])
      setNote(inv.note ?? '')
      if (inv.answered_at) setSent(true)
    })
    supabase.rpc('get_event_public').then(({ data }) => {
      if (data) setEvent((Array.isArray(data) ? data[0] : data) as EventInfo)
    })
  }, [token])

  const names = invitation?.guest_names?.filter(Boolean) ?? []
  const countdown = useCountdown(event?.event_date ?? '', INVITE_TIMING[0].time)
  const days = calendarDays(event?.event_date ?? '')

  const openEnvelope = () => {
    if (opening) return
    setOpening(true)
    sessionStorage.setItem('wp_inv_opened', '1')
    // в эталоне клапаны разъезжаются ~0.9с, потом экран конверта убирается
    window.setTimeout(() => {
      setOpened(true)
      window.scrollTo(0, 0)
    }, 900)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (willCome === null || !token) {
      setError('Выберите, сможете ли вы прийти')
      return
    }
    setSending(true)
    setError('')
    const { error: err } = await supabase.rpc('submit_rsvp', {
      p_token: token,
      p_will_come: willCome,
      p_drinks: willCome ? drinks : [],
      p_note: note,
    })
    setSending(false)
    if (err) setError('Не получилось отправить. Попробуйте ещё раз.')
    else setSent(true)
  }

  if (notFound) {
    return (
      <div className="env-screen">
        <div className="env-titles">
          <div className="env-serif">Приглашение</div>
          <div className="env-script">не найдено</div>
        </div>
        <p className="env-hint">Проверьте ссылку — возможно, она неполная.</p>
      </div>
    )
  }

  const namesLine = names.join(' и ')

  return (
    <div className="inv">
      {/* КОНВЕРТ */}
      {!opened && (
        <div className={`env-screen ${opening ? 'env-leaving' : ''}`}>
          <div className="env-flap env-flap-top" />
          <div className="env-flap env-flap-bottom" />
          <div className="env-titles">
            <div className="env-serif">Приглашение</div>
            <div className="env-script">на свадьбу</div>
          </div>
          <button className="env-seal" onClick={openEnvelope} aria-label="Открыть приглашение">
            <img src={`${BASE}invite/seal-press.png`} alt="" />
          </button>
        </div>
      )}

      {(opened || opening) && (
        <>
          {/* ГЕРОЙ */}
          <section className="hero">
            <img className="hero-photo" src={`${BASE}invite/photo-hero.jpg`} alt="" />
            <div className="hero-shade" />
            <div className="hero-caption">
              <div className="hero-names">{namesLine || 'Кирилл и Ульяна'}</div>
              <div className="hero-date">
                {event?.event_date
                  ? new Date(event.event_date + 'T12:00:00').toLocaleDateString('ru-RU', {
                      day: '2-digit', month: '2-digit', year: 'numeric',
                    })
                  : '15.08.2026'}
              </div>
            </div>
            <img className="hero-ribbon" src={`${BASE}invite/ribbon.png`} alt="" />
          </section>

          <div className="wine-body">
            {/* ДОРОГИЕ ГОСТИ */}
            <section className="sec reveal guests">
              <h2 className="scr">Дорогие гости!</h2>
              <p className="lead">
                Любовь приходит тихо и дарит нам путь, по которому мы идём вместе.
                Мы хотим разделить этот путь с вами в день нашей свадьбы и надеемся,
                что вы будете рядом, чтобы сделать его по-настоящему волшебным.
              </p>

              {days.length > 0 && (
                <div className="cal">
                  {days.map((d, i) => (
                    <div className={`cal-cell ${d.main ? 'main' : ''}`} key={i}>
                      <span className="cal-dw">{d.dw}</span>
                      <span className="cal-num">
                        {d.num}
                        {d.main && (
                          <svg className="cal-ring" viewBox="0 0 120 160" aria-hidden>
                            <path
                              d="M62 8 C 22 14, 8 52, 12 88 C 16 128, 52 152, 78 148 C 106 144, 114 108, 108 72 C 102 38, 84 12, 58 10"
                              fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round"
                            />
                          </svg>
                        )}
                      </span>
                      <span className="cal-mon">{d.mon}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="cd-wrap">
                <div className="cd-title">До торжества осталось:</div>
                {countdown && (
                  <div className="cd-row">
                    {[
                      [countdown.days, 'дней'],
                      [countdown.hours, 'часов'],
                      [countdown.minutes, 'минут'],
                      [countdown.seconds, 'секунд'],
                    ].map(([v, l]) => (
                      <div className="cd-cell" key={l as string}>
                        <b>{String(v).padStart(2, '0')}</b>
                        <span>{l}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* ТАЙМИНГ */}
            <section className="sec reveal timing" ref={timingRef}>
              <h2 className="scr">Тайминг</h2>
              <svg className="tm-curve" viewBox="0 0 390 1950" preserveAspectRatio="none" aria-hidden>
                <path
                  ref={curveRef}
                  d="M 195 0 C 385 147, 385 243, 195 390 C 5 537, 5 633, 195 780 C 385 927, 385 1023, 195 1170 C 5 1317, 5 1413, 195 1560 C 385 1707, 385 1803, 195 1950"
                  fill="none" stroke="rgba(255,252,243,0.8)" strokeWidth="1.4"
                />
              </svg>
              <img ref={flowerRef} className="tm-flower" src={`${BASE}invite/flower.png`} alt="" />
              <div className="tm-list">
                {INVITE_TIMING.map((t, i) => (
                  <div className={`tm-item tm-anim ${i % 2 ? 'right' : 'left'}`} key={i}>
                    <img className="tm-icon" src={timingIcon(t.action)} alt="" />
                    <div className="tm-name">{t.action}</div>
                    <div className="tm-time">{t.time}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* ЛОКАЦИЯ */}
            <section className="sec reveal loc">
              <div className="paper">
                <img className="paper-seal" src={`${BASE}invite/seal-branch.png`} alt="" />
                <h2 className="scr wine-text">Локация</h2>
                <p className="loc-line">Банкетный зал</p>
                <p className="loc-line muted">адрес уточняется, следите за обновлениями</p>
                <a
                  className="btn-outline"
                  href="https://yandex.ru/maps/"
                  target="_blank"
                  rel="noreferrer"
                >
                  Открыть карту
                </a>
              </div>
            </section>

            {/* DETAILS */}
            <section className="sec reveal details">
              <h2 className="scr">Details</h2>
              <div className="det-item">
                <span className="det-num">1</span>
                <p>Свои тёплые слова и пожелания приносите в сердцах, а подарки — в конвертах.</p>
              </div>
              <div className="det-item">
                <span className="det-num">2</span>
                <p>
                  Мы знаем, что на свадьбах принято дарить цветы, но не успеем насладиться их
                  красотой до отъезда в свадебное путешествие. Отличным дополнением к вашему
                  подарку будет бутылочка вина, которую мы разделим однажды вечером.
                </p>
              </div>
            </section>

            {/* ДРЕСС-КОД */}
            <section className="sec reveal dress">
              <h2 className="scr">Дресс-код</h2>
              <p className="lead">
                Мы очень ждём и готовимся к нашему незабываемому дню! Поддержите нас улыбками
                и объятиями, а также красивыми нарядами в палитре мероприятия:
              </p>
              <div className="swatches">
                <span style={{ background: 'radial-gradient(circle at 35% 30%, #fbf7ee, #e7dcc4)' }} />
                <span style={{ background: 'radial-gradient(circle at 35% 30%, #b9c39a, #8ba06e)' }} />
                <span style={{ background: 'radial-gradient(circle at 35% 30%, #f9e4e4, #e9c3c6)' }} />
                <span style={{ background: 'radial-gradient(circle at 35% 30%, #c9a3ab, #a97f8c)' }} />
              </div>
              <div className="scr sub">Примеры образов:</div>
              <div className="looks">
                <img src={`${BASE}invite/look-1.jpg`} alt="Образ 1" />
                <img src={`${BASE}invite/look-2.jpg`} alt="Образ 2" />
                <img src={`${BASE}invite/look-3.jpg`} alt="Образ 3" />
              </div>
            </section>

            {/* КОНТАКТЫ */}
            <section className="sec reveal contacts">
              <h2 className="scr">Контакты</h2>
              <p className="lead">
                Мы будем очень волноваться на свадьбе, поэтому все вопросы доверили в руки
                нашего <b>организатора</b>:
              </p>
              <a className="contact-pill" href="tel:+79217760000">Мария +7 921 776 -- --</a>
            </section>

            {/* АНКЕТА */}
            <section className="sec reveal form-sec">
              <h2 className="scr">Анкета</h2>
              <p className="form-sub">Подтвердите свое присутствие {RSVP_DEADLINE}</p>

              {sent ? (
                <div className="thanks">
                  <img className="thanks-flower" src={`${BASE}invite/flower.png`} alt="" />
                  <p className="lead">
                    Спасибо{names.length ? `, ${names.join(' и ')}` : ''}! Ваш ответ записан.
                  </p>
                  <button className="btn-ghost" onClick={() => setSent(false)}>Изменить ответ</button>
                </div>
              ) : (
                <form onSubmit={submit}>
                  <div className="q-block">
                    <div className="q-title">{names.length ? `${names.join(', ')}, получите ли вы возможность присутствовать?` : 'Получится ли у вас присутствовать?'}</div>
                    <label className="opt">
                      <input type="radio" name="come" checked={willCome === true} onChange={() => setWillCome(true)} />
                      <span className="opt-mark" />
                      Да, с удовольствием приду!
                    </label>
                    <label className="opt">
                      <input type="radio" name="come" checked={willCome === false} onChange={() => setWillCome(false)} />
                      <span className="opt-mark" />
                      К сожалению, не смогу присутствовать.
                    </label>
                  </div>

                  {willCome === true && (
                    <div className="q-block">
                      <div className="q-title">Что предпочитаете из алкоголя?</div>
                      {DRINKS.map((d) => (
                        <label className="opt" key={d}>
                          <input
                            type="checkbox"
                            checked={drinks.includes(d)}
                            onChange={(e) =>
                              setDrinks(e.target.checked ? [...drinks, d] : drinks.filter((x) => x !== d))
                            }
                          />
                          <span className="opt-mark" />
                          {d}
                        </label>
                      ))}
                    </div>
                  )}

                  <div className="q-block">
                    <div className="q-title">Есть ли аллергия на какие-либо продукты?</div>
                    <input
                      className="line-input"
                      value={note}
                      placeholder=""
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </div>

                  {error && <p className="form-error">{error}</p>}
                  <button className="btn-submit" type="submit" disabled={sending}>
                    {sending ? 'Отправляем…' : 'Отправить'}
                  </button>
                </form>
              )}
            </section>

            {/* ФИНАЛ */}
            <section className="finale">
              <img className="finale-photo" src={`${BASE}invite/photo-finale.png`} alt="" />
              <div className="finale-shade" />
              <div className="finale-text scr">До скорой встречи!</div>
            </section>
          </div>
        </>
      )}
    </div>
  )
}
