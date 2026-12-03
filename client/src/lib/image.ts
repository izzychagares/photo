/** Centre-crops an image to a square and scales it down, so profile pictures upload small and fast. */
export async function squareJpeg(file: Blob, size = 320): Promise<Blob> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => { throw new Error("We couldn't read that image. Try a JPG or PNG.") })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const out = Math.min(size, side)
    const c = document.createElement('canvas')
    c.width = c.height = out
    const g = c.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out)
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image too big'))), 'image/jpeg', 0.88))
  } finally {
    URL.revokeObjectURL(url)
  }
}
