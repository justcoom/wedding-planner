import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { createClient } from '@supabase/supabase-js'
import { calendarDays, parseNames, timeUntil } from './logic'
import type { EventInfo } from './types'

const supabase = createClient(
  'https://tleqgsxnazcoefskdthm.supabase.co',
  'sb_publishable_lKaABnPg2lY-NpBc3wlzUQ_G2cyPOhG'
)

const DRINKS = ['шампанское', 'вино белое', 'вино красное', 'виски', 'самогон/водка', 'безалкогольные напитки']
// меню — как во вкладке «Гости» планировщика
const SALADS = ['с креветкой', 'мясной']
const MAINS = ['рыба', 'стейк', 'медальоны']

// дедлайн анкеты — поменяйте при необходимости
const RSVP_DEADLINE = 'до 1 июля 2026 года'

// Тайминг для приглашения — общая канва дня (в планировщике тайминг подробнее,
// но гостей мы не грузим деталями). Время первого пункта = начало сбора.
// Иконки привязаны к пунктам явно; позиция пункта задаётся в CSS по nth-of-type
const INVITE_TIMING: { time: string; action: string; icon?: string }[] = [
  { time: '15:00', action: 'Сбор гостей, фуршет', icon: 'sketch-heart.png' },
  { time: '16:00', action: 'Торжественная церемония', icon: 'sketch-rings.png' },
  { time: '17:00', action: 'Начало банкета', icon: 'sketch-plate.png' },
  { time: '22:00', action: 'Торт', icon: 'sketch-cake.png' },
  { time: '23:00', action: 'Финал', icon: 'sketch-heart.png' },
]

// натуральные размеры иконок — резервируем место под ними, чтобы текст
// пунктов не подпрыгивал при ленивой догрузке
const ICON_DIMS: Record<string, [number, number]> = {
  'sketch-heart.png': [620, 898],
  'sketch-rings.png': [300, 207],
  'sketch-plate.png': [300, 233],
  'sketch-cake.png': [300, 422],
}

// плавное появление ленивых картинок: без этого они «выстреливают» в вёрстку резко
function markLoaded(e: React.SyntheticEvent<HTMLImageElement>) {
  e.currentTarget.classList.add('ld')
}

// фото-заглушки с макета — замените на свои в public/invite/
const BASE = import.meta.env.BASE_URL

// имена молодожёнов — на герое и в финале; имена гостей (из ссылки) — только в анкете
const COUPLE_NAMES = ['Валерий', 'Анастасия']

interface InvitationMember {
  name: string
  salad: string
  main: string
  drinks: string[]
}

interface Invitation {
  will_come: boolean | null
  note: string | null
  answered_at: string | null
  members: InvitationMember[] | null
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
    // геометрия замеряется один раз (и на resize), в кадре — только чтение scrollY:
    // никаких getBoundingClientRect/left/top на каждый кадр = 60fps на телефоне
    let geo: {
      docTop: number
      height: number
      svgTop: number
      len: number
      sx: number
      sy: number
    } | null = null
    const svg = path.ownerSVGElement
    const measure = () => {
      if (!svg || !flower) return
      const host = flower.offsetParent as HTMLElement | null
      if (!host) return
      const hostRect = host.getBoundingClientRect()
      const svgRect = svg.getBoundingClientRect()
      const vb = svg.viewBox.baseVal
      geo = {
        docTop: hostRect.top + window.scrollY,
        height: hostRect.height,
        svgTop: svgRect.top - hostRect.top,
        len: path.getTotalLength(),
        sx: svg.clientWidth / vb.width,
        sy: svg.clientHeight / vb.height,
      }
    }
    const update = () => {
      raf = 0
      if (!geo) measure()
      if (!geo || !svg || !flower) return
      const vh = window.innerHeight
      const rectTop = geo.docTop - window.scrollY
      // 0 — когда секция вошла снизу; множитель 1.15 + easing = цветок не «бежит» вперёд
      const raw = Math.min(1, Math.max(0, (vh * 0.85 - rectTop) / (geo.height * 1.15)))
      const progress = raw * raw * (3 - 2 * raw) // smoothstep
      const pt = path.getPointAtLength(progress * geo.len)
      // композитный transform вместо left/top: без пересборки layout
      flower.style.transform = `translate3d(${pt.x * geo.sx}px, ${geo.svgTop + pt.y * geo.sy}px, 0) translate(-50%, -50%)`
      flower.style.opacity = '1'
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    const onResize = () => {
      geo = null
      if (!raf) raf = requestAnimationFrame(update)
    }
    measure()
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      if (raf) cancelAnimationFrame(raf)
    }
  }, [active, dep])
}

export default function InviteApp() {
  const token = new URLSearchParams(window.location.search).get('t')
  const [opened, setOpened] = useState(false)
  const [opening, setOpening] = useState(false)
  const [invitation, setInvitation] = useState<Invitation | null>(null)
  const [notFound, setNotFound] = useState(false)
  const [event, setEvent] = useState<EventInfo | null>(null)
  const [sent, setSent] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')

  const [willCome, setWillCome] = useState<boolean | null>(null)
  const [memberChoices, setMemberChoices] = useState<InvitationMember[]>([])
  const [note, setNote] = useState('')
  const [look, setLook] = useState(0)

  useReveal(opened, event)

  // пока закрыт конверт — фон не скроллится: фиксируем страницу, чтобы
  // случайный свайп по оверлею не листал секции под ним
  useEffect(() => {
    if (opened) return
    const html = document.documentElement
    const prev = html.style.overflow
    html.style.overflow = 'hidden'
    return () => {
      html.style.overflow = prev
    }
  }, [opened])

  const timingRef = useRef<HTMLElement | null>(null)
  const curveRef = useRef<SVGPathElement | null>(null)
  const flowerRef = useRef<HTMLImageElement | null>(null)
  useTimingFlower(opened, timingRef, curveRef, flowerRef, event)

  useEffect(() => {
    if (!token) {
      // в dev-сборке без токена показываем заглушку — удобно смотреть вёрстку;
      // в проде без токена по-прежнему «не найдено»
      if (import.meta.env.DEV) {
        setInvitation({ will_come: null, note: '', answered_at: null, members: [{ name: 'Иван Иванов', salad: '', main: '', drinks: [] }, { name: 'Мария Петрова', salad: '', main: '', drinks: [] }] })
        setEvent({ event_name: 'Свадьба Валерия и Анастасии', event_date: '2026-08-15', timing: [] })
      } else {
        setNotFound(true)
      }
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
      setMemberChoices(
        (inv.members ?? []).map((m) => ({
          name: m.name,
          salad: m.salad ?? '',
          main: m.main ?? '',
          drinks: m.drinks ?? [],
        })),
      )
      setNote(inv.note ?? '')
      if (inv.answered_at) setSent(true)
    })
    supabase.rpc('get_event_public').then(({ data }) => {
      if (data) setEvent((Array.isArray(data) ? data[0] : data) as EventInfo)
    })
  }, [token])

  const names = (invitation?.members ?? []).map((m) => m.name).filter(Boolean)
  const countdown = useCountdown(event?.event_date ?? '', INVITE_TIMING[0].time)
  const days = calendarDays(event?.event_date ?? '')

  const openEnvelope = () => {
    if (opening) return
    setOpening(true)
    // клапаны разъезжаются ~1.2с, потом экран конверта убирается
    window.setTimeout(() => {
      setOpened(true)
      window.scrollTo(0, 0)
    }, 1250)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (willCome === null || !token) {
      setError('Выберите, сможете ли вы прийти')
      return
    }
    setSending(true)
    setError('')
    const { error: err } = await supabase.rpc('submit_rsvp_v2', {
      p_token: token,
      p_will_come: willCome,
      p_note: note,
      p_members: willCome
        ? memberChoices.map((m) => ({ name: m.name, salad: m.salad, main: m.main, drinks: m.drinks }))
        : [],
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

  const toggleDrink = (idx: number, d: string) =>
    setMemberChoices((prev) =>
      prev.map((m, i) => {
        if (i !== idx) return m
        const drinks = m.drinks.includes(d) ? m.drinks.filter((x) => x !== d) : [...m.drinks, d]
        return { ...m, drinks }
      }),
    )

  return (
    <div className="inv">
      {/* ЗАГЛУШКА ДЛЯ ШИРОКИХ ЭКРАНОВ: приглашение свёрстано под телефон */}
      <div className="too-wide">
        <img className="tw-flower" src={`${BASE}invite/flower.png`} alt="" />
        <div className="tw-title">Пожалуйста, откройте
приглашение с телефона</div>
        <p className="tw-sub">
          Оно свёрстано вертикально — для экрана смартфона.
          Там вас ждёт вся красота и подробности праздника!
        </p>
      </div>

      {/* КОНВЕРТ */}
      {!opened && (
        <div className={`env-screen ${opening ? 'env-leaving' : ''}`}>
          <div className="env-flap env-flap-left" />
          <div className="env-flap env-flap-right" />
          <div className="env-flap env-flap-top" />
          <div className="env-flap env-flap-bottom" />
          <div className="env-titles">
            <div className="env-serif">Приглашение</div>
            <div className="env-script">на свадьбу</div>
          </div>
          <button className="env-seal" onClick={openEnvelope} aria-label="Открыть приглашение">
            <span className="seal-wrap">
              <img src={`${BASE}invite/cats-seal.jpg`} alt="" />
            </span>
            <span className="seal-hint">Нажмите</span>
          </button>
        </div>
      )}

      {(opened || opening) && (
        /* ГЕРОЙ — монтируется в момент клика, чтобы появляться из-под клапанов */
        <section className="hero">
            <img className="hero-photo" src={`${BASE}invite/photo-hero.jpg`} alt="" />
            <div className="hero-shade" />
            <div className="hero-tag">ПРИГЛАШЕНИЕ НА СВАДЬБУ</div>
            <div className="hero-caption">
              <div className="hero-names">
                {COUPLE_NAMES.join(' и ')}
              </div>
              <div className="hero-date">
                {(event?.event_date
                  ? new Date(event.event_date + 'T12:00:00').toLocaleDateString('ru-RU', {
                      day: '2-digit', month: '2-digit', year: 'numeric',
                    })
                  : '15.08.2026'
                ).replace(/\./g, ' / ')}
              </div>
              <div className="hero-sub">НАЧАЛО НАШЕЙ НОВОЙ ИСТОРИИ</div>
            </div>
            <div className="hero-silk" />
        </section>
      )}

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
                          <svg className="cal-ring" viewBox="0 0 120 170" aria-hidden>
                            {/* мазок кисти: основной проход + сухая кисть + разрывы и брызги */}
                            <g fill="none" stroke="#fff" strokeLinecap="round">
                              {/* основной жирный проход, конец заходит поверх начала */}
                              <path
                                d="M63 10 C 32 9, 14 40, 12 80 C 10 122, 36 154, 70 153 C 101 152, 114 118, 111 80 C 108 46, 94 16, 68 11 C 58 9, 49 11, 45 14"
                                strokeWidth="8.5" opacity="0.97"
                              />
                              {/* разрыв в жирном проходе — сухая кисть у нижнего левого поворота */}
                              <path d="M30 138 C 36 145, 44 150, 52 153" strokeWidth="8.5" opacity="0.9" />
                              {/* второй проход, тоньше и со смещением */}
                              <path
                                d="M76 17 C 46 19, 21 50, 18 88 C 16 120, 33 146, 62 150"
                                strokeWidth="3" opacity="0.7"
                              />
                              <path
                                d="M26 44 C 16 60, 12 76, 13 94"
                                strokeWidth="2.4" opacity="0.5"
                              />
                              {/* нижний и верхний хвосты */}
                              <path d="M103 60 C 109 94, 104 132, 80 151" strokeWidth="2.2" opacity="0.55" />
                              <path d="M94 20 C 101 26, 107 35, 111 46" strokeWidth="3" opacity="0.7" />
                              <path d="M20 122 C 24 132, 30 141, 38 148" strokeWidth="2" opacity="0.5" />
                              {/* брызги и следы кисти по краям */}
                              <path d="M52 4 l 12 -3" strokeWidth="2.2" opacity="0.6" />
                              <path d="M6 68 l -5 7" strokeWidth="1.8" opacity="0.45" />
                              <path d="M114 94 l 6 5" strokeWidth="1.8" opacity="0.4" />
                              <path d="M40 158 l 8 3" strokeWidth="1.6" opacity="0.45" />
                              <path d="M100 148 l 6 6" strokeWidth="1.6" opacity="0.4" />
                              <path d="M116 58 l 4 -4" strokeWidth="1.4" opacity="0.35" />
                              <path d="M10 44 l -4 -5" strokeWidth="1.4" opacity="0.35" />
                            </g>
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
              <h2 className="scr">Программа дня</h2>
              {/* сцена фиксированной пропорции, как в макете: нить и пункты
                  масштабируются вместе, пункты стоят в карманах нити */}
              <div className="tm-stage">
                <svg className="tm-curve" viewBox="0 0 390 915" preserveAspectRatio="none" aria-hidden>
                  <path
                    ref={curveRef}
                    d="M34 0 C34 94 356 84 356 204 C356 309 34 314 34 419 C34 524 356 529 356 634 C356 749 34 749 34 859 C34 894 34 904 34 914"
                    fill="none" stroke="#D5BDC0" strokeWidth="1.1" strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <img ref={flowerRef} className="tm-flower" src={`${BASE}invite/flower.png`} alt="" />
                {INVITE_TIMING.map((t, i) => (
                  <div className={`tm-item tm-anim ${i % 2 ? 'right' : 'left'}`} key={i}>
                    {t.icon && (
                      <img
                        className="tm-icon"
                        loading="lazy"
                        width={ICON_DIMS[t.icon][0]}
                        height={ICON_DIMS[t.icon][1]}
                        src={`${BASE}invite/${t.icon}`}
                        alt=""
                      />
                    )}
                    <div className="tm-name">{t.action}</div>
                    <div className="tm-time">{t.time}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* МЕСТО ВСТРЕЧИ */}
            <section className="sec reveal loc">
              <div className="loc-card">
                <img
                  className="loc-hand appear"
                  loading="lazy"
                  width={360}
                  height={456}
                  src={`${BASE}invite/hand.png`}
                  alt=""
                  onLoad={markLoaded}
                  onError={markLoaded}
                />
                <div className="paper">
                  <img
                    className="paper-seal appear"
                    loading="lazy"
                    src={`${BASE}invite/cats-seal.jpg`}
                    alt=""
                    onLoad={markLoaded}
                    onError={markLoaded}
                  />
                  <h2 className="scr wine-text">Место встречи</h2>
                  <img
                    className="paper-tent appear"
                    loading="lazy"
                    width={720}
                    height={576}
                    src={`${BASE}invite/tent.jpg`}
                    alt="Шатёр «Прованс»"
                    onLoad={markLoaded}
                    onError={markLoaded}
                  />
                  <p className="loc-line">Шатёр «Прованс»</p>
                  <p className="loc-line">Новосибирск, Дом отдыха Мочище, 4</p>
                  <a
                    className="btn-outline"
                    href="https://2gis.ru/novosibirsk/geo/70000001035310956"
                    target="_blank"
                    rel="noreferrer"
                  >
                    ОТКРЫТЬ НА КАРТЕ&nbsp;&nbsp;↗
                  </a>
                </div>
              </div>
            </section>

            {/* ПОЖЕЛАНИЯ: reveal только на контенте — ленты-шёлк вне него,
                иначе на долю секунды видна рука, которую лента должна прикрывать */}
            <section className="sec details">
              <div className="reveal">
                <h2 className="scr">Важные детали</h2>
                <div className="det-item">
                  <span className="det-num">01</span>
                  <h3 className="det-title">О подарках</h3>
                  <p>Свои тёплые слова и пожелания приносите в сердцах, а подарки — в конвертах.</p>
                </div>
                <div className="det-item">
                  <span className="det-num">02</span>
                  <h3 className="det-title">Вместо цветов</h3>
                  <p>
                    Цветы украсят наш праздник, но, к сожалению, недолговечны. Если хотите дополнить
                    подарок чем-то, что принесёт радость не на один вечер, мы будем рады бутылочке
                    хорошего алкоголя или настольной игре для большой компании, чтобы мы могли
                    собраться вместе и отлично провести время.
                  </p>
                </div>
                <div className="det-item">
                  <span className="det-num">03</span>
                  <h3 className="det-title">О детях</h3>
                  <p>
                    Мы очень любим ваших детей, но решили сделать нашу свадьбу праздником только
                    для взрослых — так мы сможем провести этот вечер с вами без суеты и забот.
                    Будем благодарны, если вы сможете оставить малышей дома и разделить этот
                    праздник с нами наедине. Надеемся на ваше понимание и будем очень рады
                    видеть вас!
                  </p>
                </div>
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
                <span style={{ background: 'radial-gradient(circle at 35% 30%, #6b1a2c, #2c050e)' }} title="Бордовый" />
                <span style={{ background: 'radial-gradient(circle at 35% 30%, #ddc4a6, #c7ac91)' }} title="Бежевый" />
                <span style={{ background: 'radial-gradient(circle at 35% 30%, #5a4030, #382419)' }} title="Шоколадный" />
              </div>
              <div className="scr sub">Примеры образов:</div>
              <div className="looks-viewport">
                <div className="looks-track" style={{ transform: `translateX(-${look * 100}%)` }}>
                  <img src={`${BASE}invite/look-1.webp`} alt="Образ в бордовом" />
                  <img
                    src={`${BASE}invite/look-2.webp`}
                    alt="Образ в бежевом"
                    loading="lazy"
                    className="appear"
                    onLoad={markLoaded}
                    onError={markLoaded}
                  />
                  <img
                    src={`${BASE}invite/look-3.webp`}
                    alt="Образ в шоколадном"
                    loading="lazy"
                    className="appear"
                    onLoad={markLoaded}
                    onError={markLoaded}
                  />
                </div>
              </div>
              <div className="looks-nav">
                <button
                  className="lk-btn"
                  type="button"
                  onClick={() => setLook((l) => Math.max(0, l - 1))}
                  disabled={look === 0}
                  aria-label="Предыдущий образ"
                >
                  ←
                </button>
                <span className="lk-counter">0{look + 1} / 03</span>
                <button
                  className="lk-btn"
                  type="button"
                  onClick={() => setLook((l) => Math.min(2, l + 1))}
                  disabled={look === 2}
                  aria-label="Следующий образ"
                >
                  →
                </button>
              </div>
              <div className="lk-dots">
                {[0, 1, 2].map((i) => (
                  <span key={i} className={i === look ? 'on' : ''} />
                ))}
              </div>
            </section>

            {/* АНКЕТА */}
            <section className="sec reveal form-sec">
              <h2 className="scr">Будете с нами?</h2>
              <p className="form-sub">
                Пожалуйста, ответьте {RSVP_DEADLINE}.
                <br />
                Это поможет нам всё организовать.
              </p>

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
                    <div className="q-title">{names.length ? `${names.join(', ')}, получится ли у вас присутствовать?` : 'Получится ли у вас присутствовать?'}</div>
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
                    <>
                      <div className="q-hint q-menu-hint">
                        Выберите меню — для каждого гостя отдельно.
                        <br />Если ещё не определились — можно оставить пустым, мы уточним позже.
                      </div>
                      {memberChoices.map((m, idx) => (
                        <div className="q-block member-menu" key={idx}>
                          {memberChoices.length > 1 && <div className="q-title q-member-name">{m.name || `Гость ${idx + 1}`}</div>}
                          <div className="q-sub">Салат</div>
                          <div className="chips">
                            {SALADS.map((s) => (
                              <button
                                type="button"
                                key={s}
                                className={`chip ${m.salad === s ? 'on' : ''}`}
                                onClick={() =>
                                  setMemberChoices((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, salad: x.salad === s ? '' : s } : x)),
                                  )
                                }
                              >
                                {s}
                              </button>
                            ))}
                          </div>
                          <div className="q-sub">Горячее</div>
                          <div className="chips">
                            {MAINS.map((mm) => (
                              <button
                                type="button"
                                key={mm}
                                className={`chip ${m.main === mm ? 'on' : ''}`}
                                onClick={() =>
                                  setMemberChoices((prev) =>
                                    prev.map((x, i) => (i === idx ? { ...x, main: x.main === mm ? '' : mm } : x)),
                                  )
                                }
                              >
                                {mm}
                              </button>
                            ))}
                          </div>
                          <div className="q-sub">Напитки</div>
                          <div className="q-hint">Можно выбрать несколько вариантов</div>
                          <div className="chips">
                            {DRINKS.map((d) => (
                              <button
                                type="button"
                                key={d}
                                className={`chip ${m.drinks.includes(d) ? 'on' : ''}`}
                                onClick={() => toggleDrink(idx, d)}
                              >
                                {d}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </>
                  )}

                  {willCome === true && (
                    <div className="q-block">
                      <div className="q-title">Аллергии</div>
                      <textarea
                        className="area-input"
                        rows={2}
                        value={note}
                        placeholder="Расскажите, что нам стоит учесть"
                        onChange={(e) => setNote(e.target.value)}
                      />
                    </div>
                  )}

                  {error && <p className="form-error">{error}</p>}
                  <button className="btn-submit" type="submit" disabled={sending}>
                    {sending ? 'ОТПРАВЛЯЕМ…' : 'ОТПРАВИТЬ ОТВЕТ'}
                  </button>
                </form>
              )}
              <p className="form-note">С любовью и нетерпением ждём вашего ответа</p>
            </section>

            {/* ФИНАЛ */}
            <section className="finale">
              <img
                className="finale-photo appear"
                loading="lazy"
                width={1264}
                height={783}
                src={`${BASE}invite/photo-finale.jpg`}
                alt=""
                onLoad={markLoaded}
                onError={markLoaded}
              />
              <div className="finale-shade" />
              <div className="finale-caption">
                <div className="finale-text scr">До скорой встречи!</div>
                <div className="finale-names">{COUPLE_NAMES.join(' и ')}</div>
                <div className="finale-date">
                  {(event?.event_date
                    ? new Date(event.event_date + 'T12:00:00').toLocaleDateString('ru-RU', {
                        day: '2-digit', month: '2-digit', year: 'numeric',
                      })
                    : '15.08.2026'
                  ).replace(/\./g, ' / ')}
                </div>
              </div>
            </section>
      </div>
    </div>
  )
}
