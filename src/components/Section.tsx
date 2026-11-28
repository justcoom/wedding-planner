import type { ReactNode } from 'react'

export function Section({ title, right, children }: { title: string; right?: string; children: ReactNode }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        {right && <span className="section-right">{right}</span>}
      </div>
      {children}
    </section>
  )
}
