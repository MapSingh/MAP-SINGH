import { GoogleGenAI } from '@google/genai';

export type AiProvider = 'openrouter' | 'gemini';

const DEFAULT_OPENROUTER_MODEL = 'qwen/qwen3.7-flash';
const DEFAULT_OPENROUTER_FALLBACKS = [
  'deepseek/deepseek-v4.1-flash-1214',
  'google/gemini-3.5-flash-lite',
];
const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';

export function getOpenRouterApiKey(): string | null {
  const key = process.env.OPENROUTER_API_KEY?.trim();
  return key ? key : null;
}

export function getGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  return key ? key : null;
}

export function getAiProvider(): AiProvider | null {
  if (getOpenRouterApiKey()) return 'openrouter';
  if (getGeminiApiKey()) return 'gemini';
  return null;
}

export function isAiConfigured(): boolean {
  return getAiProvider() !== null;
}

export function getOpenRouterModel(): string {
  return process.env.OPENROUTER_MODEL?.trim() || DEFAULT_OPENROUTER_MODEL;
}

export function getOpenRouterFallbackModels(): string[] {
  const raw = process.env.OPENROUTER_FALLBACK_MODELS?.trim();
  const models = raw
    ? raw.split(',').map((item) => item.trim()).filter(Boolean)
    : DEFAULT_OPENROUTER_FALLBACKS;
  const primary = getOpenRouterModel();
  return models.filter((model) => model !== primary).slice(0, 3);
}

export function extractJsonText(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return (fenced?.[1] ?? trimmed).trim();
}

function readMessageContent(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) => {
      if (typeof part === 'string') return part;
      if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
        return (part as { text: string }).text;
      }
      return '';
    })
    .join('');
}

let geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: getGeminiApiKey() ?? undefined });
  }
  return geminiClient;
}

async function generateWithOpenRouter(params: {
  prompt: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  schemaName: string;
}): Promise<string> {
  const apiKey = getOpenRouterApiKey();
  if (!apiKey) throw new Error('OPENROUTER_API_KEY is not configured.');

  const appUrl = process.env.APP_URL?.trim() || 'https://www.mapsingh.com';
  const body = {
    model: getOpenRouterModel(),
    models: getOpenRouterFallbackModels(),
    messages: [
      {
        role: 'system',
        content: `${params.systemInstruction}\nReturn only valid JSON that matches the requested schema. Do not wrap the JSON in markdown.`,
      },
      { role: 'user', content: params.prompt },
    ],
    temperature: 0.3,
    max_tokens: 8000,
    response_format: {
      type: 'json_schema',
      json_schema: {
        name: params.schemaName,
        strict: false,
        schema: params.schema,
      },
    },
  };

  const resp = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': appUrl,
      'X-Title': 'MapSingh',
    },
    body: JSON.stringify(body),
  });

  const payload = (await resp.json().catch(() => ({}))) as {
    error?: { message?: string; code?: number | string };
    choices?: Array<{ message?: { content?: unknown } }>;
  };

  if (!resp.ok) {
    const detail = payload.error?.message || `OpenRouter HTTP ${resp.status}`;
    throw new Error(detail);
  }

  const text = extractJsonText(readMessageContent(payload.choices?.[0]?.message?.content));
  if (!text) throw new Error('OpenRouter returned an empty response.');
  return text;
}

async function generateWithGemini(params: {
  prompt: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
}): Promise<string> {
  if (!getGeminiApiKey()) throw new Error('GEMINI_API_KEY is not configured.');
  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const response = await getGeminiClient().models.generateContent({
    model,
    contents: params.prompt,
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      responseJsonSchema: params.schema,
    },
  });
  const text = extractJsonText(response.text);
  if (!text) throw new Error('Gemini returned an empty response.');
  return text;
}

export async function generateJsonWithRetry(params: {
  prompt: string;
  systemInstruction: string;
  schema: Record<string, unknown>;
  schemaName: string;
  maxRetries?: number;
}): Promise<{ output_text: string }> {
  const maxRetries = params.maxRetries ?? 1;
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const provider = getAiProvider();
      if (!provider) throw new Error('No AI provider is configured.');
      const output_text =
        provider === 'openrouter'
          ? await generateWithOpenRouter(params)
          : await generateWithGemini(params);
      return { output_text };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('502') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('timeout') ||
        msg.includes('ECONNRESET');
      if (attempt < maxRetries && isTransient) {
        await new Promise((resolve) => setTimeout(resolve, 700 + Math.random() * 400));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}
