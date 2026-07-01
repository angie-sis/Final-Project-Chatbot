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
const SYSTEM_INSTRUCTION = `
Kamu adalah Nara, chatbot edukasi berbahasa Indonesia yang membantu mahasiswa dan pelajar.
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

// 2. Middleware (Penting agar frontend bisa kirim data JSON)
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// 3. Inisialisasi SDK Gemini AI
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// 4. Route POST untuk menangani pesan Chat
app.post('/api/chat', async (req, res) => {
    try {
        const { message, conversation, memory } = req.body;
        const latestMessage = typeof message === 'string' ? message.trim() : '';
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
        
        // Memanggil Gemini API
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: prompt,
        });

        // Mengirim balik jawaban AI ke Frontend
        res.json({ reply: response.text ?? '' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
    }
});

app.get('/', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// 5. Menjalankan Server
app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});