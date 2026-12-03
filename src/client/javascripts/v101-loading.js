document.addEventListener('DOMContentLoaded', () => {
  const el = document.getElementById('loading-redirect')
  if (!el) {
    return
  }
  const next = el.getAttribute('data-next')
  const delay = Number.parseInt(el.getAttribute('data-delay') || '700', 10)
  window.setTimeout(() => {
    globalThis.location.href = next
  }, delay)
})
