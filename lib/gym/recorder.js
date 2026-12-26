// Recording a short voice note in the browser: { state, seconds, start, stop }.
import { useCallback, useEffect, useRef, useState } from 'react'

export const MAX_SECONDS = 120
const TYPES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']

export const canRecord = () =>
  typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

const explain = (e) =>
  e?.name === 'NotAllowedError'
    ? 'The microphone is blocked. Allow it for this site in your browser’s settings, or type instead.'
    : e?.name === 'NotFoundError'
      ? 'No microphone was found. Type instead.'
      : 'The microphone couldn’t be started. Try again, or type instead.'

/** `onDone(blob)` gets the recording when you stop, or when the time runs out. */
export function useRecorder({ onDone, onError }) {
  const [state, setState] = useState('idle') // 'idle' | 'starting' | 'recording'
  const [seconds, setSeconds] = useState(0)
  const recorder = useRef(null)
  const gone = useRef(false)

  const stop = useCallback(() => {
    if (recorder.current?.state === 'recording') recorder.current.stop()
  }, [])

  // Leaving the page lets go of the microphone and throws the recording away.
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      stop()
    }
  }, [stop])

  useEffect(() => {
    if (state !== 'recording') return
    const from = Date.now()
    const timer = setInterval(() => {
      const s = Math.floor((Date.now() - from) / 1000)
      setSeconds(s)
      if (s >= MAX_SECONDS) stop()
    }, 250)
    return () => clearInterval(timer)
  }, [state, stop])

  const start = async () => {
    setState('starting')
    setSeconds(0)
    let stream = null
    const release = () => stream?.getTracks().forEach((t) => t.stop())
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (gone.current) return release()
      const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t))
      const r = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
      const chunks = []
      r.ondataavailable = (e) => e.data.size && chunks.push(e.data)
      r.onstop = () => {
        release()
        if (gone.current) return
        setState('idle')
        onDone(new Blob(chunks, { type: r.mimeType }))
      }
      recorder.current = r
      r.start()
      setState('recording')
    } catch (e) {
      release()
      if (gone.current) return
      setState('idle')
      onError(explain(e))
    }
  }

  return { state, seconds, start, stop }
}
