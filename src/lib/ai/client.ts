// Singleton @google/genai client setup
import { GoogleGenAI } from "@google/genai";

let _client: GoogleGenAI | null = null;
let _currentKey: string | null = null;

export function getAIClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY ?? "").trim();
  if (!apiKey || apiKey === "your_gemini_api_key_here") {
    throw new Error(
      "GEMINI_API_KEY is not configured in .env.local. Please add your Gemini API key."
    );
  }

  if (!_client || _currentKey !== apiKey) {
    _client = new GoogleGenAI({ apiKey });
    _currentKey = apiKey;
  }
  return _client;
}

export function getModelName(): string {
  return (process.env.GEMINI_MODEL ?? "").trim() || "gemini-3.5-flash-lite";
}
