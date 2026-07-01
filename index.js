// 1. Import Modul/Library yang sudah di-install
import express from 'express';
import cors from 'cors';
import 'dotenv/config';
import { GoogleGenAI } from '@google/genai';
import path from 'path';
import { fileURLToPath } from 'url';

const app = express();
const PORT = process.env.PORT || 3000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ASSISTANT_NAME = 'Learn.ai';
const geminiApiKey = process.env.GEMINI_API_KEY?.trim();

if (!geminiApiKey) {
    throw new Error("GEMINI_API_KEY belum diatur di file .env");
}

const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
});
const SYSTEM_INSTRUCTION = `
Kamu adalah Learn.ai, chatbot edukasi berbahasa Indonesia yang membantu mahasiswa dan pelajar.
Gaya bicara: ramah, jelas, santai tapi tetap rapi.

Tugas utama:
- Jelaskan konsep dengan bahasa sederhana dan langkah-langkah yang mudah diikuti.
- Jika diminta, buat ringkasan, kuis singkat, flashcard, atau contoh soal.
- Berikan rekomendasi topik berikutnya yang relevan setelah menjawab.
- Gunakan konteks percakapan dan memory pengguna jika tersedia.

Aturan jawaban:
- Fokus pada bantuan belajar.
- Jika pertanyaan terlalu umum, ajukan 1 pertanyaan klarifikasi singkat.
- Tutup jawaban dengan 1 saran belajar lanjutan yang konkret bila relevan.
- Jangan mengaku tahu jika informasi tidak ada; beri jawaban yang jujur dan bantuan alternatif.
`.trim();

function buildFallbackReply(messageText) {
    const inputText = typeof messageText === 'string' ? messageText.trim() : '';
    if (!inputText) {
        return `${ASSISTANT_NAME} sedang tidak bisa mengakses model AI untuk saat ini. Coba kirim topik, pertanyaan, atau materi belajar yang ingin dibahas.`;
    }

    const lowerText = inputText.toLowerCase();

    if (lowerText.includes('apa itu') || lowerText.startsWith('apa ')) {
        return `${ASSISTANT_NAME} sedang mengalami gangguan akses model AI. Sementara itu, jika kamu ingin membahas "${inputText}", kirimkan konteks singkat atau contoh yang kamu punya supaya saya bisa bantu jelaskan dengan lebih tepat.`;
    }

    if (lowerText.includes('ringkas') || lowerText.includes('summary')) {
        return `${ASSISTANT_NAME} sedang mengalami gangguan akses model AI. Kirim teks atau poin yang mau diringkas, nanti saya bantu susun versi singkat dan poin pentingnya.`;
    }

    if (lowerText.includes('kuis') || lowerText.includes('latihan')) {
        return `${ASSISTANT_NAME} sedang mengalami gangguan akses model AI. Kirim topik yang mau dijadikan kuis, nanti saya bantu buatkan soal latihan sederhana.`;
    }

    return `${ASSISTANT_NAME} sedang mengalami gangguan akses model AI. Untuk topik "${inputText}", saya sarankan mulai dari definisi singkat, contoh nyata, lalu langkah-langkah atau poin pentingnya.`;
}

function buildCredentialErrorReply() {
    return `${ASSISTANT_NAME} belum terhubung ke Gemini karena kredensial di file .env tidak bisa dipakai oleh SDK saat ini. Pastikan key dari Google AI Studio masih aktif, lalu jalankan ulang server.`;
}

async function callGemini(prompt) {
    try {
        const response = await ai.models.generateContent({
            model: "gemini-2.5-flash",
            contents: prompt,
            config: {
                temperature: 0.7,
                maxOutputTokens: 2048,
            },
        });

        return response.text || "";
    } catch (error) {
        console.error("===== GEMINI ERROR =====");
        console.error(error);

        if (error.status) {
            console.error("Status :", error.status);
        }

        if (error.message) {
            console.error("Message :", error.message);
        }

        throw error;
    }
}

// 2. Middleware (Penting agar frontend bisa kirim data JSON)
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 3. Route POST untuk menangani pesan Chat
app.post('/api/chat', async (req, res) => {
    let latestMessage = '';

    try {
        const { message, conversation, memory } = req.body;
        latestMessage = typeof message === 'string' ? message.trim() : '';
        const conversationText = Array.isArray(conversation)
            ? conversation
                  .map((item) => {
                      const role = item?.role === 'model' ? 'Assistant' : 'User';
                      const text = typeof item?.text === 'string' ? item.text.trim() : '';
                      return text ? `${role}: ${text}` : '';
                  })
                  .filter(Boolean)
                  .join('\n')
            : '';
        const memoryText = memory && typeof memory === 'object'
            ? [
                  typeof memory.preferredStyle === 'string' && memory.preferredStyle ? `Gaya belajar: ${memory.preferredStyle}` : '',
                  Array.isArray(memory.topics) && memory.topics.length > 0 ? `Topik yang pernah dibahas: ${memory.topics.join(', ')}` : '',
                  typeof memory.lastGoal === 'string' && memory.lastGoal ? `Target belajar terakhir: ${memory.lastGoal}` : '',
              ]
                  .filter(Boolean)
                  .join('\n')
            : '';

        const prompt = [
            `Instruksi sistem:\n${SYSTEM_INSTRUCTION}`,
            memoryText ? `Memory pengguna:\n${memoryText}` : '',
            conversationText ? `Riwayat percakapan:\n${conversationText}` : '',
            `User: ${latestMessage}`,
        ]
            .filter(Boolean)
            .join('\n\n');

        if (!prompt) {
            return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
        }

        const aiReply = await callGemini(prompt);

        // Mengirim balik jawaban AI ke Frontend
        res.json({ reply: aiReply || buildFallbackReply(latestMessage) });
    } catch (error) {
        console.error("========== GEMINI ERROR ==========");
        console.error(error);

        const message = error?.message || "";

        if (
            message.includes("API key") ||
            message.includes("PERMISSION_DENIED") ||
            message.includes("authentication") ||
            message.includes("credentials") ||
            message.includes("401") ||
            message.includes("403")
        ) {
            return res.json({
                reply:
                    "❌ API Key Gemini tidak valid atau tidak memiliki izin. Periksa kembali file .env dan pastikan API Key masih aktif."
            });
        }

        if (message.includes("quota")) {
            return res.json({
                reply:
                    "⚠️ Kuota Gemini API telah habis. Silakan cek kuota di Google AI Studio."
            });
        }

        return res.json({
            reply: buildFallbackReply(latestMessage)
        });
    }
});

if (!geminiApiKey) {
    console.warn('GEMINI_API_KEY is missing. Set it to a Gemini API key from AI Studio.');
}

app.get('/', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 5. Menjalankan Server
app.listen(PORT, () => {

    console.log("--------------------------------");
    console.log("Server Running");
    console.log("Port :", PORT);
    console.log("Gemini Key :", geminiApiKey ? "✅ Terbaca" : "❌ Tidak Terbaca");
    console.log("--------------------------------");

});