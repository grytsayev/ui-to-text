export function rgbToHex(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`.toUpperCase();
}

export function dominantColor(rgba: Buffer, width: number, height: number): string {
  const totalPixels = width * height;
  let rSum = 0, gSum = 0, bSum = 0;

  for (let i = 0; i < totalPixels * 4; i += 4) {
    rSum += rgba[i];
    gSum += rgba[i + 1];
    bSum += rgba[i + 2];
  }

  return rgbToHex(
    Math.round(rSum / totalPixels),
    Math.round(gSum / totalPixels),
    Math.round(bSum / totalPixels),
  );
}
