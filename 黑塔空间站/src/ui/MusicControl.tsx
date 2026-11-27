import { useCallback, useEffect, useRef, useState } from 'react'
import { MusicIcon } from './Icons'

type MusicStatus = 'loading' | 'playing' | 'ready' | 'paused' | 'error'

const TRACK_SRC = `${import.meta.env.BASE_URL}audio/space-walk.flac`
const TARGET_VOLUME = 0.42

export function MusicControl() {
  const audioRef = useRef<HTMLAudioElement>(null)
  const [status, setStatus] = useState<MusicStatus>('loading')
  const statusRef = useRef<MusicStatus>('loading')
  const fadeFrame = useRef<number | null>(null)
  const attempting = useRef(false)

  useEffect(() => {
    statusRef.current = status
  }, [status])

  const cancelFade = useCallback(() => {
    if (fadeFrame.current !== null) {
      cancelAnimationFrame(fadeFrame.current)
      fadeFrame.current = null
    }
  }, [])

  const fadeTo = useCallback(
    (target: number, duration = 1400) => {
      const audio = audioRef.current
      if (!audio) return
      cancelFade()
      const from = audio.volume
      const startedAt = performance.now()
      const step = (now: number) => {
        const progress = Math.min((now - startedAt) / duration, 1)
        const eased = 1 - Math.pow(1 - progress, 3)
        audio.volume = Math.max(0, Math.min(1, from + (target - from) * eased))
        if (progress < 1) {
          fadeFrame.current = requestAnimationFrame(step)
        } else {
          fadeFrame.current = null
        }
      }
      fadeFrame.current = requestAnimationFrame(step)
    },
    [cancelFade],
  )

  const attemptPlay = useCallback(async () => {
    const audio = audioRef.current
    if (!audio || attempting.current) return
    attempting.current = true
    audio.muted = false
    audio.volume = 0

    try {
      await audio.play()
      attempting.current = false
      statusRef.current = 'playing'
      setStatus('playing')
      fadeTo(TARGET_VOLUME)
    } catch (error) {
      attempting.current = false
      const name = error instanceof DOMException ? error.name : ''
      if (name === 'NotAllowedError') {
        statusRef.current = 'ready'
        setStatus('ready')
      } else {
        statusRef.current = 'error'
        setStatus('error')
      }
    }
  }, [fadeTo])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.loop = true
    audio.volume = 0

    let mounted = true
    const init = window.setTimeout(() => {
      if (mounted) void attemptPlay()
    }, 180)

    return () => {
      mounted = false
      window.clearTimeout(init)
      cancelFade()
      audio.pause()
    }
  }, [attemptPlay, cancelFade])

  // If the browser blocks audible autoplay, the first real interaction starts it.
  useEffect(() => {
    if (status !== 'ready') return

    const unlock = (event: Event) => {
      const target = event.target
      if (target instanceof Element && target.closest('.music-button')) return
      if (statusRef.current !== 'ready') return
      void attemptPlay()
    }

    const eventNames = ['pointerdown', 'keydown', 'touchend', 'click'] as const
    eventNames.forEach((eventName) => {
      window.addEventListener(eventName, unlock, { capture: true })
    })
    return () => {
      eventNames.forEach((eventName) => {
        window.removeEventListener(eventName, unlock, { capture: true })
      })
    }
  }, [status, attemptPlay])

  const handleToggle = async () => {
    const audio = audioRef.current
    if (!audio || status === 'loading' || status === 'error') return

    if (status === 'playing') {
      cancelFade()
      audio.pause()
      statusRef.current = 'paused'
      setStatus('paused')
      return
    }

    await attemptPlay()
  }

  const isPlaying = status === 'playing'
  const label =
    status === 'error'
      ? '背景音乐加载失败'
      : isPlaying
        ? '暂停背景音乐'
        : status === 'paused'
          ? '继续播放背景音乐'
          : '播放背景音乐'

  return (
    <>
      <audio
        ref={audioRef}
        src={TRACK_SRC}
        loop
        preload="auto"
        playsInline
        aria-label="Space Walk — HOYO-MiX"
        onError={() => {
          statusRef.current = 'error'
          setStatus('error')
        }}
      />
      <button
        type="button"
        className={`icon-button music-button is-${status}`}
        onClick={() => void handleToggle()}
        aria-label={label}
        aria-pressed={isPlaying}
        title={`${label} · Space Walk / HOYO-MiX`}
      >
        <MusicIcon className="music-icon" />
        {isPlaying && (
          <span className="music-eq" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
        {status === 'ready' && <span className="music-ready-dot" aria-hidden="true" />}
      </button>

      {status === 'ready' && (
        <div className="music-hint" role="status" aria-live="polite">
          <span className="music-hint-eq" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="music-hint-copy">
            点击任意位置开启背景音乐
            <small>SPACE WALK · HOYO-MiX</small>
          </span>
        </div>
      )}
    </>
  )
}
