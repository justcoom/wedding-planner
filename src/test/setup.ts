import '@testing-library/jest-dom/vitest'

// jsdom может не иметь crypto.randomUUID — подстраховка
if (!window.crypto.randomUUID) {
  let n = 0
  Object.defineProperty(window.crypto, 'randomUUID', {
    value: () => `uuid-${++n}-${Math.random().toString(36).slice(2, 10)}`,
  })
}

// буфер обмена в jsdom
if (!navigator.clipboard) {
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: () => Promise.resolve() },
    writable: true,
  })
}
