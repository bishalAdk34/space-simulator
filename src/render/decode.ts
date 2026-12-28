/** Decodes a picture without colour changes. Browsers refuse now and then when memory is short, so it is tried again. */
export async function decode(blob: Blob, flip: boolean): Promise<ImageBitmap> {
  for (let i = 0; ; i++) {
    try {
      return await createImageBitmap(blob, { imageOrientation: flip ? 'flipY' : 'from-image', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    } catch (e) {
      if (i === 4) throw e;
      await new Promise((r) => setTimeout(r, 200 * 2 ** i));
    }
  }
}
