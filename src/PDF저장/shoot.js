// 쪽 그림의 한 부분을 화면이 그리는 대로 그려 PNG 로 뜬다. → { png, x, y, w, h }, 보이는 것이 없으면 null
const small = 0.5
export async function shoot(svg, W, H, k = 3) {
  const src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    // 작게 한 번 그려 어디에 있는지 보고, 그 자리만 크게 그린다
    const c = new OffscreenCanvas(Math.ceil(W * small), Math.ceil(H * small))
    const g = c.getContext('2d', { willReadFrequently: true })
    g.drawImage(img, 0, 0, W * small, H * small)
    const d = new Uint32Array(g.getImageData(0, 0, c.width, c.height).data.buffer)
    let [x1, y1, x2, y2] = [c.width, c.height, -1, -1]
    for (let y = 0, i = 0; y < c.height; y++) {
      for (let x = 0; x < c.width; x++, i++) {
        if (d[i]) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; y2 = y }
      }
    }
    if (x2 < 0) return null
    const [x, y] = [Math.max(0, x1 / small - 2), Math.max(0, y1 / small - 2)]
    const [w, h] = [Math.min(W, (x2 + 1) / small + 2) - x, Math.min(H, (y2 + 1) / small + 2) - y]
    const o = new OffscreenCanvas(Math.ceil(w * k), Math.ceil(h * k))
    o.getContext('2d').drawImage(img, -x * k, -y * k, W * k, H * k)
    return { png: new Uint8Array(await (await o.convertToBlob({ type: 'image/png' })).arrayBuffer()), x, y, w: o.width / k, h: o.height / k }
  } finally {
    URL.revokeObjectURL(src)
  }
}
