// 교사가 올린 사진을 자동으로 두 가지 크기로 만들어요.
//  - 고화질(large): 긴 변 최대 4000px → 확대해서 볼 때 사용
//  - 미리보기(thumb): 긴 변 1000px → 목록·작품 창에서 빠르게 보여줄 때 사용
const LARGE_MAX = 4000;
const THUMB_MAX = 1000;

export async function processImage(file) {
  if (/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)) throw new Error('HEIC');
  const src = await decode(file);
  const large = await encode(src, LARGE_MAX, 0.9);
  const thumb = await encode(src, THUMB_MAX, 0.82);
  if (src.close) src.close();
  return { large, thumb };
}

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = canvasOf(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, 0, 0);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

const toBlob = (canvas, type, q) => new Promise((r) => canvas.toBlob(r, type, q));

async function encode(src, maxSide, quality) {
  const w0 = src.width, h0 = src.height;
  const scale = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));

  // 많이 줄일 때 글씨가 깨지지 않도록 절반씩 단계적으로 줄여요.
  let cur = src, cw = w0, ch = h0;
  while (cw / 2 > w) {
    const c = canvasOf(Math.round(cw / 2), Math.round(ch / 2));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(cur, 0, 0, c.width, c.height);
    cur = c; cw = c.width; ch = c.height;
  }
  const out = canvasOf(w, h);
  const g = out.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(cur, 0, 0, w, h);

  let blob = await toBlob(out, 'image/webp', quality);
  let ext = 'webp';
  if (!blob || blob.type !== 'image/webp') { // WebP를 못 만드는 브라우저(일부 Safari)는 JPG로
    blob = await toBlob(out, 'image/jpeg', quality);
    ext = 'jpg';
  }
  return { blob, width: w, height: h, ext };
}
