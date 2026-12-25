type NativeDetector = { detect: (image: ImageBitmap) => Promise<{ rawValue: string }[]> }
type NativeDetectorClass = new (options: { formats: string[] }) => NativeDetector

const readWithBrowser = async (image: ImageBitmap): Promise<string | null> => {
  const Detector = (window as unknown as { BarcodeDetector?: NativeDetectorClass }).BarcodeDetector
  if (!Detector) return null
  try {
    const found = await new Detector({ formats: ["qr_code"] }).detect(image)
    return found.find(code => code.rawValue)?.rawValue ?? null
  } catch {
    return null
  }
}

/**
 * Reads the QR code in a photo. Everything happens on this device: the photo is not uploaded.
 * Returns null when no QR code can be read.
 */
export async function readQrImage(file: File): Promise<string | null> {
  const image = await createImageBitmap(file)
  try {
    const native = await readWithBrowser(image)
    if (native) return native

    const { default: jsQR } = await import("jsqr")
    const canvas = document.createElement("canvas")
    const context = canvas.getContext("2d", { willReadFrequently: true })
    if (!context) return null

    // Large photos often read better when made smaller, and a small code in a wide photo
    // reads better when only the middle of the photo is used.
    for (const part of [1, 0.6]) {
      const sourceWidth = image.width * part
      const sourceHeight = image.height * part
      for (const longest of [1000, 600, 1600]) {
        const scale = Math.min(1, longest / Math.max(sourceWidth, sourceHeight))
        canvas.width = Math.max(1, Math.round(sourceWidth * scale))
        canvas.height = Math.max(1, Math.round(sourceHeight * scale))
        context.fillStyle = "#fff"
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(
          image,
          (image.width - sourceWidth) / 2, (image.height - sourceHeight) / 2, sourceWidth, sourceHeight,
          0, 0, canvas.width, canvas.height
        )
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
        const code = jsQR(pixels.data, pixels.width, pixels.height)
        if (code?.data) return code.data
      }
    }
    return null
  } finally {
    image.close()
  }
}
