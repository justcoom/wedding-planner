import { useEffect, useState } from 'react'

interface Props {
  value: number
  onCommit: (n: number) => void
  className?: string
  /** подсказка пустого поля; по умолчанию «0» */
  placeholder?: string
  min?: number
  step?: number
  title?: string
}

/**
 * Числовое поле с черновиком: ноль не предзаполнен (пустое поле = 0),
 * печатать можно поверх — значение коммитится только из валидного ввода.
 * Черновик хранится отдельно, поэтому «0» не прилипает к началу ввода.
 */
export function NumberInput({ value, onCommit, className, placeholder, min = 0, step, title }: Props) {
  const [draft, setDraft] = useState(value === 0 ? '' : String(value))

  // синхронизация извне, но не во время правки черновика (иначе съедает «4.»)
  useEffect(() => {
    setDraft((d) => (Number(d) === value ? d : value === 0 ? '' : String(value)))
  }, [value])

  return (
    <input
      type="text"
      inputMode="decimal"
      className={className}
      placeholder={placeholder ?? '0'}
      title={title}
      value={draft}
      onChange={(e) => {
        const v = e.target.value.replace(',', '.')
        setDraft(v)
        if (v.trim() === '') return // пусто = 0, коммитим на blur
        const n = Number(v)
        if (!Number.isNaN(n) && n >= min) onCommit(step ? Math.round(n / step) * step : n)
      }}
      onBlur={() => {
        const n = Number(draft)
        if (draft.trim() === '' || Number.isNaN(n) || n < min) {
          onCommit(value) // откат к последнему валидному
          setDraft(value === 0 ? '' : String(value))
        }
      }}
    />
  )
}
