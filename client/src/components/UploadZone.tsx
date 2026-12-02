import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Loader2 } from 'lucide-react'
import { api } from '../lib/api'
import { useToast } from './Toast'
import { cheer } from '../lib/cheers'


export function UploadZone({ albumId }: { albumId: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const qc = useQueryClient()
  const toast = useToast()
  const upload = useMutation({
    mutationFn: (files: File[]) => api.upload(albumId, files),
    onSuccess: ({ uploaded }) => {
      qc.invalidateQueries()
      toast(uploaded ? `+${uploaded} photo${uploaded > 1 ? 's' : ''} · ${cheer()}` : 'No supported images found', uploaded ? '🎉' : '🤔')
    },
    onError: (e) => toast(e.message, '⚠️'),
  })
  const send = (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((f) => f.type.startsWith('image/'))
    if (files.length) upload.mutate(files)
  }

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setOver(true) }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files) }}
      onClick={() => input.current?.click()}
      className={`flex cursor-pointer items-center justify-center gap-3 rounded-3xl border-2 border-dashed px-6 py-8 text-center transition
        ${over ? 'scale-[1.01] border-pink bg-blush/50' : 'border-pink/25 bg-white/70 hover:border-pink/60'}`}
    >
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { send(e.target.files); e.target.value = '' }} />
      {upload.isPending
        ? <><Loader2 className="size-6 animate-spin" /><span className="font-semibold">Uploading…</span></>
        : <><ImagePlus className="size-6 text-pink" />
            <span className="font-semibold">Drop photos here <span className="font-normal text-black/50">or click to choose</span></span></>}
    </div>
  )
}
