export interface OCRResult {
  text: string;
  confidence: number;
}

export async function extractText(imageBuffer: Buffer): Promise<OCRResult> {
  return { text: '', confidence: 0 };
}
