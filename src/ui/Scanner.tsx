import jsQR from 'jsqr'
import { useEffect, useRef, useState } from 'react'
import { parseKey } from '../domain/syncKey'
import { useI18n } from '../i18n'

/** Reads a connect QR code with the camera. Safari has no built-in barcode detection. */
export default function Scanner({ onKey }: { onKey: (key: string) => void }) {
  const { t } = useI18n()
  const video = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const found = useRef(onKey)
  found.current = onKey

  useEffect(() => {
    let stream: MediaStream | undefined
    let timer: number | undefined
    let stopped = false
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })

    const scan = () => {
      const source = video.current
      if (source && context && source.videoWidth) {
        canvas.width = source.videoWidth
        canvas.height = source.videoHeight
        context.drawImage(source, 0, 0)
        const code = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height)
        const key = code && parseKey(code.data)
        if (key) return found.current(key)
      }
      timer = window.setTimeout(scan, 250)
    }

    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        if (stopped || !video.current) return stream.getTracks().forEach((track) => track.stop())
        video.current.srcObject = stream
        await video.current.play()
        scan()
      } catch {
        if (!stopped) setFailed(true)
      }
    })()

    return () => {
      stopped = true
      clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  if (failed) return <p role="alert">{t('scan.noCamera')}</p>
  return (
    <>
      <video ref={video} className="scanner" playsInline muted aria-label={t('scan.title')} />
      <p>{t('scan.hint')}</p>
    </>
  )
}
