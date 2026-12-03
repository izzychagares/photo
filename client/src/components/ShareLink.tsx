import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Check, Copy, Download, RefreshCw, Share2 } from 'lucide-react'
import { isPreview } from '../lib/api'
import { joinUrl } from '../lib/links'
import { useConfirmTap } from '../lib/useConfirmTap'
import { useToast } from './Toast'

/** Host-only invite card: QR code, link, copy/share, and a reset that kills the old link. */
export function ShareLink({ code, title, onReset }: { code: string; title: string; onReset: () => void }) {
  const toast = useToast()
  const url = joinUrl(code)
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const reset = useConfirmTap(onReset)

  useEffect(() => {
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--color-ink').trim() || '#3b1f3a'
    QRCode.toDataURL(url, { margin: 1, width: 560, errorCorrectionLevel: 'M', color: { dark: ink, light: '#ffffff' } }).then(setQr, () => setQr(''))
  }, [url])

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); toast('Link copied', '🔗') }
    catch { toast("Couldn't copy. Select the link and copy it.", '😵') }
  }
  const share = () => navigator.share?.({ title, text: `Join "${title}" on myphoto`, url }).catch(() => {})
  const canShare = !isPreview && typeof navigator.share === 'function'
  const btn = 'flex flex-1 items-center justify-center gap-1.5 rounded-full py-2.5 text-sm font-extrabold transition active:scale-95'

  return (
    <div className="rounded-[24px] bg-gradient-to-br from-butter to-blush p-4 text-center ring-1 ring-pink/15">
      <div className="mx-auto w-44 rounded-[20px] bg-white p-2.5 shadow-md">
        {qr ? <img src={qr} alt={`QR code for ${title}`} className="aspect-square w-full" data-qr /> : <div className="aspect-square" />}
      </div>
      <p className="mt-3 text-xs font-semibold text-ink/60">
        {isPreview ? 'Scan or enter this code' : 'Scan with any phone camera. Opens in the browser, no app needed.'}
      </p>
      <button onClick={copy} className="mt-2 w-full truncate rounded-2xl bg-white/80 px-3 py-2.5 font-mono text-sm font-bold tracking-wide ring-1 ring-pink/15" title="Copy link">
        {url}
      </button>
      <div className="mt-3 flex gap-2">
        <button onClick={copy} className={`${btn} bg-pink text-white shadow-lg shadow-pink/30`}>
          {copied ? <Check className="size-4" strokeWidth={3} /> : <Copy className="size-4" />} {copied ? 'Copied' : isPreview ? 'Copy code' : 'Copy link'}
        </button>
        {canShare && <button onClick={share} className={`${btn} bg-white text-ink ring-1 ring-black/5`}><Share2 className="size-4" /> Share</button>}
        {!isPreview && qr && (
          <a href={qr} download={`${title} QR.png`} className={`${btn} bg-white text-ink ring-1 ring-black/5`}><Download className="size-4" /> QR</a>
        )}
      </div>
      <button onClick={reset.onClick} className={`mt-3 inline-flex items-center gap-1 text-xs font-bold transition ${reset.armed ? 'text-coral' : 'text-ink/45 hover:text-ink'}`}>
        <RefreshCw className="size-3.5" /> {reset.armed ? 'Tap again: the old link and QR stop working' : 'Make a new link'}
      </button>
    </div>
  )
}
