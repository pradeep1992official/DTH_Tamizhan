import { technicianAssetMaxBytes, type TechnicianAssetKind } from './technicianApi';

function encodeJpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
}

export async function prepareTechnicianUpload(file: File, kind: TechnicianAssetKind) {
  const limit = technicianAssetMaxBytes(kind);
  const identity = kind.startsWith('identity-');
  if (identity && file.type === 'application/pdf') return file;
  if (!file.type.startsWith('image/') || !file.size) throw new Error('Choose a photo that can be opened on this device.');
  if (identity && file.size <= limit && ['image/jpeg', 'image/png'].includes(file.type)) return file;

  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode().catch(() => { throw new Error('This photo could not be opened. Try taking it again or selecting a JPG or PNG.'); });
    const maxSide = identity ? 2400 : 1600;
    const ratio = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    if (ratio === 1 && file.size <= limit && ['image/jpeg', 'image/png'].includes(file.type)) return file;

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Could not prepare the image. Select a smaller photo.');
    for (const scale of [1, 0.8, 0.65]) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio * scale));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const compressed = await encodeJpeg(canvas, identity ? 0.9 : 0.84);
      if (compressed && compressed.size <= limit) {
        if (file.size <= compressed.size && ['image/jpeg', 'image/png'].includes(file.type)) return file;
        return new File([compressed], `${file.name.replace(/\.[^.]+$/, '') || 'photo'}.jpg`, { type: 'image/jpeg' });
      }
    }
    throw new Error('The image is too large. Try taking it again or choosing a smaller photo.');
  } finally {
    URL.revokeObjectURL(source);
  }
}
