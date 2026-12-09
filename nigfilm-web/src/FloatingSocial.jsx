import { useEffect, useRef, useState } from 'react'
import './FloatingSocial.css'

const LINKS = {
  telegram: 'https://t.me/Nigfilm_channel',
  whatsapp: 'https://whatsapp.com/channel/0029Vb9rHd1DeON1CZ9AQY2A',
}
const KEY = 'nf_social_pos_v1'
const SIZE = 52, GAP = 12, H = SIZE * 2 + GAP

function clamp(p) {
  const w = window.innerWidth, h = window.innerHeight
  return { x: Math.min(Math.max(6, p.x), w - SIZE - 6), y: Math.min(Math.max(70, p.y), h - H - 80) }
}
function initial() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && typeof s.x === 'number') return clamp(s) } catch { /* ignore */ }
  return clamp({ x: window.innerWidth - SIZE - 14, y: window.innerHeight - H - 110 })
}

const TgIcon = () => (
  <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path fill="#fff" d="M21.5 4.3 18.4 19c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-1 .5l.3-4.7 8.6-7.8c.4-.3-.1-.5-.6-.2L6.6 13 2 11.6c-1-.3-1-1 .2-1.5l18-6.9c.8-.3 1.6.2 1.3 1.1z"/></svg>
)
const WaIcon = () => (
  <svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path fill="#fff" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.4.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1 2.7c.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>
)

export default function FloatingSocial() {
  const [pos, setPos] = useState(initial)
  const [dragging, setDragging] = useState(false)
  const drag = useRef(null)

  useEffect(() => {
    const onResize = () => setPos(p => clamp(p))
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const down = e => {
    drag.current = { sx: e.clientX, sy: e.clientY, ox: pos.x, oy: pos.y, moved: false, id: e.pointerId }
  }
  const move = e => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy
    if (!d.moved && Math.hypot(dx, dy) < 6) return
    if (!d.moved) { d.moved = true; setDragging(true); e.currentTarget.setPointerCapture?.(d.id) }
    setPos(clamp({ x: d.ox + dx, y: d.oy + dy }))
  }
  const up = () => {
    const d = drag.current
    drag.current = null
    if (d?.moved) {
      setDragging(false)
      setPos(p => {
        const snapped = clamp({ x: p.x + SIZE / 2 < window.innerWidth / 2 ? 10 : window.innerWidth - SIZE - 10, y: p.y })
        try { localStorage.setItem(KEY, JSON.stringify(snapped)) } catch { /* ignore */ }
        return snapped
      })
    }
  }
  const open = (url, e) => {
    if (dragging || drag.current?.moved) { e.preventDefault(); return }
  }

  return (
    <div
      className={`nf-social ${dragging ? 'is-dragging' : ''}`}
      style={{ transform: `translate(${pos.x}px, ${pos.y}px)` }}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
    >
      <a className="nf-social-btn tg" href={LINKS.telegram} target="_blank" rel="noopener noreferrer"
         aria-label="Telegram channel" onClick={e => open(LINKS.telegram, e)} draggable="false"><TgIcon /></a>
      <a className="nf-social-btn wa" href={LINKS.whatsapp} target="_blank" rel="noopener noreferrer"
         aria-label="WhatsApp channel" onClick={e => open(LINKS.whatsapp, e)} draggable="false"><WaIcon /></a>
    </div>
  )
}
