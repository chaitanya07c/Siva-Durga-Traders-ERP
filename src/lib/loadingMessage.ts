import { toast } from "sonner"

/**
 * Shows a "please wait" message and returns the function that takes it away.
 *
 * Do not use toast.loading() and toast.dismiss() directly around building a PDF.
 * The message appears a moment after it is asked for. A PDF is often built without
 * a pause, so the message was closed before it had appeared, and then stayed on
 * the screen for good. Here a message that is no longer needed never appears, and
 * one that did appear is closed only after it is on the screen.
 */
export const showLoading = (message: string): (() => void) => {
  let id: string | number | undefined
  const timer = setTimeout(() => {
    id = toast.loading(message)
  })
  return () => {
    clearTimeout(timer)
    if (id !== undefined) setTimeout(() => toast.dismiss(id))
  }
}
