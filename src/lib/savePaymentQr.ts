import { isIPhoneOrIPad } from "./installApp"

const WIDTH = 800
const MARGIN = 80

type PaymentPicture = {
  /** The QR code as drawn on the screen. */
  qr: SVGSVGElement
  /** Lines under the QR code, such as the name and the amount. */
  lines: string[]
  filename: string
}

const loadSvg = async (svg: SVGSVGElement) => {
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`
  await image.decode()
  return image
}

/**
 * Saves the payment QR code as a picture, to be opened from the gallery in PhonePe.
 * An iPhone gets its share list, which has Save Image, because its downloads do not reach Photos.
 * Returns false when the person closed that list.
 */
export async function savePaymentQr({ qr, lines, filename }: PaymentPicture): Promise<boolean> {
  const canvas = document.createElement("canvas")
  const size = WIDTH - MARGIN * 2
  canvas.width = WIDTH
  canvas.height = WIDTH + lines.length * 60
  const context = canvas.getContext("2d")
  if (!context) throw new Error("This browser cannot draw pictures")

  const image = await loadSvg(qr)
  context.fillStyle = "#fff"
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.imageSmoothingEnabled = false
  context.drawImage(image, MARGIN, MARGIN, size, size)
  context.fillStyle = "#000"
  context.textAlign = "center"
  context.font = "600 40px sans-serif"
  lines.forEach((line, i) => context.fillText(line, WIDTH / 2, WIDTH + i * 60, size))

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"))
  if (!blob) throw new Error("The picture could not be made")

  if (isIPhoneOrIPad()) {
    const file = new File([blob], filename, { type: "image/png" })
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        return true
      } catch (err) {
        if ((err as Error).name === "AbortError") return false
      }
    }
  }

  const link = document.createElement("a")
  link.href = URL.createObjectURL(blob)
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  return true
}
