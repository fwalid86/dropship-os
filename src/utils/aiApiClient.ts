export interface AiApiErrorPayload {
  error?: string;
  message?: string;
  retryAfterSeconds?: number;
}

export async function parseAiJsonResponse<T = Record<string, unknown>>(
  resp: Response,
  fallbackErrorMessage = 'Gagal menghubungi layanan Gemini AI.'
): Promise<T> {
  const rawText = await resp.text();
  let parsed: (T & AiApiErrorPayload) | null = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText) as T & AiApiErrorPayload;
    } catch {
      parsed = null;
    }
  }

  if (!resp.ok) {
    const serverMessage =
      parsed && typeof parsed.message === 'string' && parsed.message.trim()
        ? parsed.message.trim()
        : resp.status === 429
          ? 'Kuota atau batas kecepatan Gemini API tercapai (429 RESOURCE_EXHAUSTED). Silakan tunggu sebentar atau periksa API key & kuota di Settings > Secrets.'
          : fallbackErrorMessage;
    throw new Error(serverMessage);
  }

  if (!parsed) {
    throw new Error(fallbackErrorMessage);
  }

  return parsed;
}
