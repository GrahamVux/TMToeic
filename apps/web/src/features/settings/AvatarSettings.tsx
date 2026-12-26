import { useAuth } from '@/app/AuthContext'
import { AccountAvatar } from '@/components/ui/AccountAvatar'
import { Button } from '@/components/ui/Button'
import { InlineLoading } from '@/components/ui/LoadingScreen'
import { Card } from '@/components/ui/Primitives'
import { useWardrobe } from '@/features/honor/WardrobeContext'
import { api, apiUpload } from '@/lib/api'
import { AVATAR_MAX_BYTES, AVATAR_MIME_TYPES, getFrameDef, type AccountAvatarDto } from '@toeic/shared'
import { useMutation } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export function AvatarSettings() {
  const { user, viewing, avatarChanged } = useAuth()
  const { openWardrobe } = useWardrobe()
  const location = useLocation()
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (location.hash !== '#frames' && location.hash !== '#wallet') return
    openWardrobe(location.hash === '#wallet' ? 'wallet' : 'frames')
    void navigate(`${location.pathname}${location.search}`, { replace: true })
  }, [location.hash, location.pathname, location.search, navigate, openWardrobe])
  const change = useMutation({
    mutationFn: (file: File | null) => file
      ? apiUpload<AccountAvatarDto>('/me/avatar', file, file.type || 'application/octet-stream')
      : api<AccountAvatarDto>('/me/avatar', { method: 'DELETE' }),
    onSuccess: (result) => {
      avatarChanged(result)
      setMessage(result.avatarUrl ? 'Đã cập nhật ảnh đại diện.' : 'Đã gỡ ảnh đại diện.')
    },
    onError: (err) => setError(err.message),
  })

  function save(file: File | null) {
    setError('')
    setMessage('')
    if (file && (file.size > AVATAR_MAX_BYTES || (file.type && !AVATAR_MIME_TYPES.some((mime) => mime === file.type)))) {
      setError('Vui lòng chọn ảnh JPG, PNG hoặc WebP tối đa 4 MB.')
      return
    }
    change.mutate(file)
  }

  if (!user) return null
  const frameDef = getFrameDef(user.avatarFrame)

  return (
    <>
      <Card id="frames" className="scroll-mt-24 p-6">
        <div className="flex flex-wrap items-center gap-4">
          <AccountAvatar name={user.fullName} url={user.avatarUrl} frameId={user.avatarFrame} className="size-16 text-xl" />
          <div className="min-w-0 flex-1">
            <h2 className="font-semibold">Ảnh đại diện & Khung viền</h2>
            <p className="mt-1 text-xs text-ink-soft">
              JPG, PNG hoặc WebP, tối đa 4 MB. Khung đang đeo: <strong>{frameDef.name}</strong> • Điểm thưởng: <strong>{user.rewardPoints.toLocaleString('vi-VN')} điểm</strong>.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!viewing && (
                <>
                  <input ref={input} type="file" hidden accept={AVATAR_MIME_TYPES.join(',')} onChange={(event) => {
                    const file = event.currentTarget.files?.[0]
                    event.currentTarget.value = ''
                    if (file) save(file)
                  }} />
                  <Button type="button" disabled={change.isPending} onClick={() => input.current?.click()}>{user.avatarUrl ? 'Đổi ảnh' : 'Chọn ảnh'}</Button>
                  {user.avatarUrl && <Button type="button" variant="ghost" disabled={change.isPending} onClick={() => save(null)}>Gỡ ảnh</Button>}
                </>
              )}
              <Button type="button" variant="paper" onClick={() => openWardrobe('frames')}>
                <Sparkles className="size-4 text-gold-deep" /> Đổi khung viền & Ví điểm
              </Button>
            </div>
          </div>
        </div>
        {change.isPending ? (
          <InlineLoading size="xs" message="Đang lưu ảnh…" className="mt-3" />
        ) : message ? (
          <p role="status" className="mt-3 text-sm text-ink-soft">
            {message}
          </p>
        ) : null}
        {error && <p role="alert" className="mt-3 rounded-xl border border-danger/25 bg-danger-soft px-3 py-2 text-sm text-danger">{error}</p>}
      </Card>
    </>
  )
}

export function StaffProfilePage() {
  const { user } = useAuth()
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="serif text-3xl">Tài khoản cá nhân</h1>
        <p className="mt-1 text-sm text-ink-soft">{user?.fullName} · {user?.username}</p>
      </header>
      <AvatarSettings />
    </div>
  )
}
