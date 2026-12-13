import { GenerateContentParameters, GenerateContentResponse, GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_TEXT_MODEL = 'gemini-4-hydrogen';

export interface ParsedGeminiError {
  httpStatus: number;
  error:
    | 'GEMINI_API_KEY_UNCONFIGURED'
    | 'GEMINI_QUOTA_EXCEEDED'
    | 'GEMINI_RATE_LIMITED'
    | 'GEMINI_AUTH_ERROR'
    | 'GEMINI_BAD_REQUEST'
    | 'GEMINI_MODEL_NOT_FOUND'
    | 'GEMINI_UNAVAILABLE'
    | 'GEMINI_UPSTREAM_ERROR';
  message: string;
  shortReason: string;
  retryAfterSeconds?: number;
  isTransient: boolean;
  isHardQuotaExhausted: boolean;
}

export function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key.trim(),
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface RawGeminiErrorPayload {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: Array<{
      '@type'?: string;
      retryDelay?: string;
      reason?: string;
      violations?: Array<{ quotaMetric?: string; quotaId?: string }>;
    }>;
  };
}

function tryExtractPayloadFromMessage(rawMsg: string): RawGeminiErrorPayload | null {
  const trimmed = rawMsg.trim();
  const jsonStart = trimmed.indexOf('{');
  if (jsonStart === -1) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(jsonStart)) as RawGeminiErrorPayload;
    if (parsed && typeof parsed === 'object' && parsed.error) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function parseRetryDelaySeconds(details?: NonNullable<RawGeminiErrorPayload['error']>['details']): number | undefined {
  if (!Array.isArray(details)) return undefined;
  for (const d of details) {
    if (typeof d?.retryDelay === 'string') {
      const match = d.retryDelay.match(/^(\d+(?:\.\d+)?)s$/i);
      if (match) {
        return Math.max(1, Math.ceil(Number(match[1])));
      }
    }
  }
  return undefined;
}

export function parseGeminiApiError(
  err: unknown,
  fallbackMessage = 'Gagal menghubungi layanan Gemini AI.'
): ParsedGeminiError {
  const errObj = (err && typeof err === 'object' ? err : {}) as {
    status?: number;
    code?: number;
    message?: string;
    name?: string;
  };

  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof errObj.message === 'string'
        ? errObj.message
        : String(err || fallbackMessage);

  const nestedPayload = tryExtractPayloadFromMessage(rawMessage);
  const nestedError = nestedPayload?.error;

  const statusCode =
    typeof errObj.status === 'number'
      ? errObj.status
      : typeof nestedError?.code === 'number'
        ? nestedError.code
        : typeof errObj.code === 'number'
          ? errObj.code
          : 502;

  const apiStatus = (nestedError?.status || '').toUpperCase();
  const innerMessage = (nestedError?.message || rawMessage || fallbackMessage).trim();
  const lowerMsg = innerMessage.toLowerCase();
  const retryAfterSeconds = parseRetryDelaySeconds(nestedError?.details);

  const isHardQuota =
    lowerMsg.includes('exceeded your current quota') ||
    lowerMsg.includes('check your plan and billing') ||
    lowerMsg.includes('quota_limit_value') ||
    lowerMsg.includes('limit: 0');

  if (statusCode === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    if (isHardQuota) {
      return {
        httpStatus: 429,
        error: 'GEMINI_QUOTA_EXCEEDED',
        shortReason: innerMessage,
        retryAfterSeconds,
        isTransient: false,
        isHardQuotaExhausted: true,
        message:
          'Kuota Gemini API saat ini telah habis (429 RESOURCE_EXHAUSTED). Silakan periksa batas pemakaian atau pilih API key dengan paket billing aktif melalui panel Settings > Secrets, lalu coba kembali.',
      };
    }

    const waitHint = retryAfterSeconds
      ? ` Silakan tunggu sekitar ${retryAfterSeconds} detik lalu coba lagi`
      : ' Silakan tunggu beberapa saat lalu coba lagi';
    return {
      httpStatus: 429,
      error: 'GEMINI_RATE_LIMITED',
      shortReason: innerMessage,
      retryAfterSeconds,
      isTransient: true,
      isHardQuotaExhausted: false,
      message: `Batas kecepatan permintaan Gemini API tercapai (429 RESOURCE_EXHAUSTED).${waitHint}, atau gunakan API key dengan kuota lebih tinggi di panel Settings > Secrets.`,
    };
  }

  if (
    statusCode === 403 ||
    apiStatus === 'PERMISSION_DENIED' ||
    lowerMsg.includes('permission denied')
  ) {
    return {
      httpStatus: 403,
      error: 'GEMINI_AUTH_ERROR',
      shortReason: innerMessage,
      isTransient: false,
      isHardQuotaExhausted: false,
      message:
        'Akses ke Gemini API ditolak (403 PERMISSION_DENIED). Periksa kembali izin dan keaktifan GEMINI_API_KEY Anda di panel Settings > Secrets.',
    };
  }

  if (
    statusCode === 400 ||
    apiStatus === 'INVALID_ARGUMENT' ||
    lowerMsg.includes('api_key_invalid') ||
    lowerMsg.includes('api key not valid')
  ) {
    const isInvalidKey =
      lowerMsg.includes('api_key_invalid') || lowerMsg.includes('api key not valid');
    return {
      httpStatus: 400,
      error: isInvalidKey ? 'GEMINI_AUTH_ERROR' : 'GEMINI_BAD_REQUEST',
      shortReason: innerMessage,
      isTransient: false,
      isHardQuotaExhausted: false,
      message: isInvalidKey
        ? 'GEMINI_API_KEY tidak valid (400 API_KEY_INVALID). Silakan periksa atau perbarui API key Anda di panel Settings > Secrets.'
        : `Permintaan ke Gemini AI tidak valid: ${innerMessage}`,
    };
  }

  if (statusCode === 404 || apiStatus === 'NOT_FOUND') {
    return {
      httpStatus: 404,
      error: 'GEMINI_MODEL_NOT_FOUND',
      shortReason: innerMessage,
      isTransient: false,
      isHardQuotaExhausted: false,
      message: `Model Gemini yang diminta (${DEFAULT_GEMINI_TEXT_MODEL}) tidak tersedia atau belum didukung pada endpoint ini.`,
    };
  }

  if (
    statusCode === 503 ||
    statusCode === 504 ||
    apiStatus === 'UNAVAILABLE' ||
    lowerMsg.includes('fetch failed') ||
    lowerMsg.includes('econnreset') ||
    lowerMsg.includes('timed out')
  ) {
    return {
      httpStatus: 503,
      error: 'GEMINI_UNAVAILABLE',
      shortReason: innerMessage,
      isTransient: true,
      isHardQuotaExhausted: false,
      message:
        'Layanan Gemini AI sedang sibuk atau mengalami gangguan jaringan sementara. Silakan coba beberapa saat lagi.',
    };
  }

  return {
    httpStatus: statusCode >= 400 && statusCode < 600 ? statusCode : 502,
    error: 'GEMINI_UPSTREAM_ERROR',
    shortReason: innerMessage,
    isTransient: statusCode >= 500,
    isHardQuotaExhausted: false,
    message: innerMessage && !innerMessage.startsWith('{') ? innerMessage : fallbackMessage,
  };
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function generateContentWithRetry(
  ai: GoogleGenAI,
  params: GenerateContentParameters,
  options: RetryOptions = {}
): Promise<GenerateContentResponse> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 900;
  const maxDelayMs = options.maxDelayMs ?? 3500;
  const sleep = options.sleepFn ?? defaultSleep;

  let attempt = 0;
  while (true) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      const parsed = parseGeminiApiError(err);
      if (!parsed.isTransient || attempt >= maxRetries) {
        throw err;
      }
      const jitter = Math.floor(Math.random() * 250);
      const retryHintMs =
        parsed.retryAfterSeconds && parsed.retryAfterSeconds <= 4
          ? parsed.retryAfterSeconds * 1000
          : 0;
      const exponential = Math.min(maxDelayMs, baseDelayMs * 2 ** attempt + jitter);
      const waitMs = Math.min(maxDelayMs, Math.max(exponential, retryHintMs));
      attempt += 1;
      await sleep(waitMs);
    }
  }
}
