import { useState, type FormEvent } from 'react'
import { signInWithPassword } from '../lib/db'

export function AuthScreen() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [state, setState] = useState<'idle' | 'checking'>('idle')
  const [error, setError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!email.trim() || !password) return
    setState('checking')
    setError('')
    const { error: err } = await signInWithPassword(email.trim(), password)
    if (err) {
      setError('Неверная почта или пароль')
      setState('idle')
    }
  }

  return (
    <div className="auth-wrap">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-icon">💍</div>
        <h1>Свадьба — планировщик</h1>
        <p className="auth-text">Войдите, чтобы открыть планировщик</p>
        <input
          className="input"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="Почта"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          className="input"
          type="password"
          autoComplete="current-password"
          placeholder="Пароль"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="auth-error">{error}</p>}
        <button className="btn" type="submit" disabled={state === 'checking'}>
          {state === 'checking' ? 'Проверяем…' : 'Войти'}
        </button>
      </form>
    </div>
  )
}
