import { useSyncExternalStore } from "react"

/** Chrome, Edge and Samsung Internet send this when the site can be installed. */
type InstallPromptEvent = Event & { prompt: () => Promise<unknown> }

let promptEvent: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

const setPromptEvent = (next: InstallPromptEvent | null) => {
  promptEvent = next
  listeners.forEach((listener) => listener())
}

/** Call once, before the app is drawn: the browser sends the event only once. */
export const setUpInstall = () => {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault()
    setPromptEvent(event as InstallPromptEvent)
  })
  window.addEventListener("appinstalled", () => setPromptEvent(null))
  if (import.meta.env.PROD && "serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js").catch((err) => console.warn("Offline page not set up:", err))
  }
}

/** True when opened from the installed app, not in a browser tab. */
export const isInstalledApp = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

export const isAndroid = () => /Android/i.test(navigator.userAgent)

// An iPad says it is a Mac, but a Mac has no touch screen.
export const isIPhoneOrIPad = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/** Whether the browser can show its own install question now. */
export const useCanInstall = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    () => promptEvent !== null
  )

export const installApp = async () => {
  const event = promptEvent
  if (!event) return
  setPromptEvent(null) // The browser lets each event be used once.
  await event.prompt()
}
