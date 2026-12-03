import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Clock, Lock, Send, Trash2, X } from 'lucide-react'
import { api, type Album, type Message, type Photo } from '../lib/api'
import { useUser } from '../lib/user'
import { timeAgo } from '../lib/cheers'
import { Avatar } from './Avatar'
import { useToast } from './Toast'

/** Album group chat. Polls while open; hosts approve or remove pending messages. */
export function Chat({ album, attach, onClearAttach, onOpenPhoto }: {
  album: Album; attach: Photo | null; onClearAttach: () => void; onOpenPhoto: (photoId: string) => void
}) {
  const { user } = useUser()
  const qc = useQueryClient()
  const toast = useToast()
  const key = ['messages', album.id]
  const { data: messages = [], isLoading } = useQuery({ queryKey: key, queryFn: () => api.messages(album.id), refetchInterval: 4000 })
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null)
  const isHost = album.role === 'host'
  const canPost = !album.settings.locked || isHost

  const lastId = messages.at(-1)?.id
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }) }, [lastId])

  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['album', album.id] }); qc.invalidateQueries({ queryKey: ['albums'] }) }
  const send = useMutation({
    mutationFn: (m: { body: string; photo: Photo | null }) => api.sendMessage(album.id, m.body, m.photo?.id),
    onMutate: ({ body, photo }) => {
      // show it straight away
      const optimistic: Message = {
        id: `tmp-${Date.now()}`, body, createdAt: Math.floor(Date.now() / 1000),
        status: album.settings.approveComments && !isHost ? 'pending' : 'approved',
        user: user && { id: user.id, name: user.name, color: user.color, avatar: user.avatar },
        photo: photo && { id: photo.id, url: photo.url },
      }
      qc.setQueryData<Message[]>(key, (m = []) => [...m, optimistic])
      setText(''); onClearAttach()
    },
    onSuccess: ({ status }) => { if (status === 'pending') toast('Sent! It shows up once the host approves it', '⏳') },
    onError: (e) => toast(e.message, '😵'),
    onSettled: refresh,
  })
  const approve = useMutation({ mutationFn: api.approveMessage, onSuccess: () => { refresh(); toast('Approved', '✅') } })
  const remove = useMutation({ mutationFn: api.deleteMessage, onSuccess: () => { setPicked(null); refresh() } })

  return (
    <div className="mx-auto max-w-xl">
      <div className="space-y-3 pb-4">
        {messages.length === 0 && !isLoading && (
          <div className="rounded-[28px] bg-white/70 px-6 py-12 text-center ring-1 ring-black/5">
            <div className="text-4xl">💬</div>
            <p className="mt-3 font-bold">Start the chat</p>
            <p className="mt-1 text-sm text-ink/55">Talk about the pics, plan the next meetup, hype each other up.</p>
          </div>
        )}
        {messages.map((m, i) => {
          const mine = m.user?.id === user?.id
          const sameAsPrev = messages[i - 1]?.user?.id === m.user?.id && m.createdAt - messages[i - 1].createdAt < 600
          const pending = m.status === 'pending'
          const canDelete = mine || isHost
          return (
            <div key={m.id} className={`animate-fade-up flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''} ${sameAsPrev ? '-mt-2' : ''}`}>
              {!mine && (sameAsPrev ? <span className="w-8 shrink-0" /> : m.user ? <Avatar name={m.user.name} color={m.user.color} src={m.user.avatar} size={32} /> : <span className="size-8" />)}
              <div className={`flex max-w-[78%] flex-col ${mine ? 'items-end' : 'items-start'}`}>
                {!mine && !sameAsPrev && <span className="mb-0.5 px-2 text-xs font-bold text-ink/55">{m.user?.name ?? 'Someone'}</span>}
                <button type="button" onClick={() => canDelete && setPicked(picked === m.id ? null : m.id)}
                  className={`overflow-hidden text-left text-[15px] leading-snug shadow-sm transition ${pending ? 'opacity-70 ring-2 ring-dashed ring-pink/40' : ''}
                    ${mine ? 'rounded-[20px] rounded-br-md bg-pink text-white' : 'rounded-[20px] rounded-bl-md bg-white ring-1 ring-black/5'}`}>
                  {m.photo && (
                    <img src={m.photo.url} alt="" onClick={(e) => { e.stopPropagation(); onOpenPhoto(m.photo!.id) }}
                      className="max-h-48 w-full min-w-40 cursor-zoom-in object-cover" />
                  )}
                  <span className="block whitespace-pre-wrap px-3.5 py-2 [overflow-wrap:anywhere]">{m.body}</span>
                </button>
                <span className="mt-0.5 flex items-center gap-1 px-2 text-[11px] font-semibold text-ink/40">
                  {pending && <><Clock className="size-3" /> {isHost && !mine ? 'Needs your approval' : 'Waiting for approval'} ·</>} {timeAgo(m.createdAt)}
                </span>
                {(picked === m.id || (isHost && pending && !mine)) && (
                  <div className="mt-1 flex gap-1.5">
                    {isHost && pending && (
                      <button onClick={() => approve.mutate(m.id)} className="flex items-center gap-1 rounded-full bg-pink px-3 py-1 text-xs font-extrabold text-white">
                        <Check className="size-3.5" strokeWidth={3} /> Approve
                      </button>
                    )}
                    {canDelete && (
                      <button onClick={() => remove.mutate(m.id)} className="flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-coral ring-1 ring-coral/30">
                        <Trash2 className="size-3.5" /> {pending && isHost && !mine ? 'Decline' : 'Delete'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )
        })}
        <div ref={end} />
      </div>

      <div className="sticky bottom-28 z-20">
        {canPost ? (
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate({ body: text.trim(), photo: attach }) }}
            className="rounded-[26px] bg-white/95 p-1.5 shadow-[0_10px_30px_-10px_color-mix(in_srgb,var(--color-pink)_45%,transparent)] ring-1 ring-pink/15 backdrop-blur">
            {attach && (
              <div className="m-1 mb-1.5 flex items-center gap-2 rounded-2xl bg-blush/50 p-1.5 pr-2">
                <img src={attach.url} alt="" className="size-10 rounded-xl object-cover" />
                <span className="min-w-0 flex-1 truncate text-xs font-bold">Talking about this photo</span>
                <button type="button" onClick={onClearAttach} aria-label="Remove photo" className="rounded-full p-1 hover:bg-white"><X className="size-4" /></button>
              </div>
            )}
            <div className="flex items-end gap-1.5">
              <textarea id="chat-input" value={text} rows={1} maxLength={1000} placeholder={`Message ${album.name}`}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (text.trim()) send.mutate({ body: text.trim(), photo: attach }) } }}
                className="max-h-32 min-h-11 flex-1 resize-none bg-transparent px-3.5 py-2.5 outline-none [field-sizing:content]" />
              <button disabled={!text.trim()} aria-label="Send"
                className="flex size-11 shrink-0 items-center justify-center rounded-full bg-pink text-white shadow-md shadow-pink/30 transition active:scale-90 disabled:opacity-30">
                <Send className="size-5" />
              </button>
            </div>
            {album.settings.approveComments && !isHost && (
              <p className="px-3.5 pb-1 text-[11px] font-semibold text-ink/45">The host approves messages before everyone sees them.</p>
            )}
          </form>
        ) : (
          <div className="flex items-center justify-center gap-2 rounded-full bg-white/90 py-3.5 text-sm font-bold text-ink/55 ring-1 ring-black/5">
            <Lock className="size-4" /> The host locked this album. Only they can post.
          </div>
        )}
      </div>
    </div>
  )
}
