import axios from "axios";
import type { NextApiRequest, NextApiResponse } from "next";

const GOOGLE_TIMEOUT_MS = 3500;
const FALLBACK_TIMEOUT_MS = 4000;
const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function inferSourceLang(text: string, targetLang: string): string {
  if (/[\u0B80-\u0BFF]/.test(text)) return "ta";
  if (/[\u0900-\u097F]/.test(text)) return "hi";
  if (/[\u0600-\u06FF]/.test(text)) return "ar";
  if (/[\u4E00-\u9FFF]/.test(text)) return "zh-CN";
  if (/[\u0400-\u04FF]/.test(text)) return "ru";
  return targetLang === "en" ? "es" : "en";
}

async function translateViaGoogle(text: string, targetLang: string): Promise<string> {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
  const response = await axios.get(url, {
    timeout: GOOGLE_TIMEOUT_MS,
    headers: { "User-Agent": BROWSER_USER_AGENT },
  });

  if (Array.isArray(response.data?.[0])) {
    const translated = response.data[0]
      .map((item: unknown) => (Array.isArray(item) && typeof item[0] === "string" ? item[0] : ""))
      .join("");
    if (translated) return translated;
  }
  throw new Error("Invalid Google Translate response");
}

async function translateViaLingva(text: string, targetLang: string): Promise<string> {
  const safeText = text.replace(/\//g, " ");
  const url = `https://lingva.ml/api/v1/auto/${encodeURIComponent(targetLang)}/${encodeURIComponent(safeText)}`;
  const response = await axios.get(url, { timeout: FALLBACK_TIMEOUT_MS });
  if (typeof response.data?.translation === "string" && response.data.translation) {
    return response.data.translation;
  }
  throw new Error("Invalid Lingva response");
}

async function translateViaMyMemory(text: string, targetLang: string): Promise<string> {
  const sourceLang = inferSourceLang(text, targetLang);
  if (sourceLang === targetLang) {
    return text;
  }
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(`${sourceLang}|${targetLang}`)}`;
  const response = await axios.get(url, { timeout: FALLBACK_TIMEOUT_MS });
  if (
    response.data?.responseStatus === 200 &&
    typeof response.data?.responseData?.translatedText === "string" &&
    response.data.responseData.translatedText
  ) {
    return response.data.responseData.translatedText;
  }
  throw new Error("Invalid MyMemory response");
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ message: "Method not allowed" });
  }

  const { text, targetLang } = req.body ?? {};
  if (typeof text !== "string" || !text.trim() || typeof targetLang !== "string" || !targetLang.trim()) {
    return res.status(400).json({ message: "Missing text or target language" });
  }

  const trimmedText = text.trim();
  const trimmedLang = targetLang.trim();

  try {
    const translatedText = await translateViaGoogle(trimmedText, trimmedLang);
    return res.status(200).json({ translatedText });
  } catch (googleErr) {
    try {
      const translatedText = await Promise.any([
        translateViaLingva(trimmedText, trimmedLang),
        translateViaMyMemory(trimmedText, trimmedLang),
      ]);
      return res.status(200).json({ translatedText });
    } catch (fallbackErr) {
      console.error("All Vercel translation providers failed:", googleErr, fallbackErr);
      return res.status(502).json({ message: "Translation failed across all providers" });
    }
  }
}
