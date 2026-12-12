import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY;
  if (!key || key === 'MY_GEMINI_API_KEY' || key.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  const ai = getGeminiClient();
  res.json({
    ok: true,
    aiConfigured: Boolean(ai),
    timezone: 'Asia/Jakarta',
  });
});

app.post('/api/ai/chat', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY_UNCONFIGURED',
      message: 'GEMINI_API_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const { message, businessContext, history } = req.body as {
      message: string;
      businessContext: Record<string, unknown>;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    if (!message || typeof message !== 'string') {
      res.status(400).json({ error: 'INVALID_REQUEST', message: 'Pesan tidak boleh kosong.' });
      return;
    }

    const systemInstruction = `Kamu adalah Asisten Bisnis AI untuk Dropship OS (fokus pasar Indonesia, mata uang IDR / Rupiah).
Jawab dalam Bahasa Indonesia yang ringkas, profesional, berbasis data aktual yang diberikan pada konteks bisnis berikut.
Jangan mengarang angka di luar konteks. Bedakan antara laba kotor (gross profit) dan estimasi laba bersih (net profit).
Jika user meminta aksi sensitif (transaksi keuangan, ubah harga massal, kirim pesan ke supplier, refund, atau batalkan pesanan), usulkan aksi melalui field suggestedAction agar user mengkonfirmasi secara eksplisit sebelum dieksekusi.

KONTEKS BISNIS AKTUAL:
${JSON.stringify(businessContext, null, 2)}`;

    const conversationText = (history || [])
      .slice(-6)
      .map((h) => `${h.role === 'user' ? 'Pengguna' : 'Asisten'}: ${h.content}`)
      .join('\n');

    const prompt = conversationText
      ? `${conversationText}\nPengguna: ${message}`
      : message;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            reply: {
              type: Type.STRING,
              description: 'Jawaban analisis bisnis yang ringkas, jelas, dan akurat.',
            },
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Maksimal 3 poin temuan utama dari data.',
            },
            suggestedAction: {
              type: Type.OBJECT,
              properties: {
                type: {
                  type: Type.STRING,
                  description:
                    'Salah satu dari: NONE, ADJUST_PRICE, CANCEL_ORDER, REFUND_ORDER, SEND_SUPPLIER_REMINDER, RECORD_EXPENSE',
                },
                title: { type: Type.STRING },
                description: { type: Type.STRING },
                requiresConfirmation: { type: Type.BOOLEAN },
                targetId: { type: Type.STRING },
                payloadValue: { type: Type.NUMBER },
              },
            },
          },
          required: ['reply', 'highlights'],
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim());
    res.json({
      source: 'gemini',
      ...parsed,
    });
  } catch (err) {
    console.error('Gemini chat error:', err);
    res.status(502).json({
      error: 'GEMINI_UPSTREAM_ERROR',
      message: err instanceof Error ? err.message : 'Gagal menghubungi layanan Gemini AI.',
    });
  }
});

app.post('/api/ai/marketing', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'GEMINI_API_KEY_UNCONFIGURED',
      message: 'GEMINI_API_KEY belum dikonfigurasi di server.',
    });
    return;
  }

  try {
    const { mode, productName, category, sellingPrice, channel, tone } = req.body as {
      mode: 'caption' | 'description' | 'script';
      productName: string;
      category: string;
      sellingPrice: number;
      channel: string;
      tone: string;
    };

    const modeLabel =
      mode === 'caption'
        ? 'Caption media sosial yang menarik & CTA jelas'
        : mode === 'description'
          ? 'Deskripsi produk marketplace SEO-friendly dengan poin keunggulan'
          : 'Naskah video pendek (TikTok/Reels 30 detik dengan hook, isi, CTA)';

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Buatkan ${modeLabel} dalam Bahasa Indonesia untuk produk dropship berikut:
Nama Produk: ${productName}
Kategori: ${category}
Harga Jual: Rp ${sellingPrice.toLocaleString('id-ID')}
Kanal Target: ${channel}
Gaya Bahasa: ${tone}
Jangan gunakan klaim palsu atau berlebihan.`,
    });

    res.json({
      source: 'gemini',
      content: response.text ?? '',
    });
  } catch (err) {
    console.error('Gemini marketing error:', err);
    res.status(502).json({
      error: 'GEMINI_UPSTREAM_ERROR',
      message: err instanceof Error ? err.message : 'Gagal menghasilkan konten AI.',
    });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const httpServer = http.createServer(app);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR !== 'false';
    const vite = await createViteServer({
      plugins: disableHmr
        ? [
            {
              name: 'disable-hmr-client-websocket',
              enforce: 'post',
              transform(code: string, id: string) {
                if (id.replace(/\\/g, '/').endsWith('/vite/dist/client/client.mjs')) {
                  return {
                    code: code.replace(
                      'transport.connect(createHMRHandler(handleMessage));',
                      '/* HMR disabled: WebSocket transport connect skipped */'
                    ),
                    map: null,
                  };
                }
              },
            },
          ]
        : [],
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Dropship OS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
