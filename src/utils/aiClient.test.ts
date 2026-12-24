import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  extractJsonText,
  getAiProvider,
  getOpenRouterFallbackModels,
  getOpenRouterModel,
  isAiConfigured,
} from './aiClient';

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  for (const key of Object.keys(process.env)) {
    if (!(key in ORIGINAL_ENV)) delete process.env[key];
  }
  Object.assign(process.env, ORIGINAL_ENV);
});

describe('aiClient configuration', () => {
  it('prefers OpenRouter when both keys exist', () => {
    process.env.OPENROUTER_API_KEY = 'or-test';
    process.env.GEMINI_API_KEY = 'gemini-test';
    assert.equal(getAiProvider(), 'openrouter');
    assert.equal(isAiConfigured(), true);
  });

  it('falls back to Gemini when OpenRouter is unset', () => {
    delete process.env.OPENROUTER_API_KEY;
    process.env.GEMINI_API_KEY = 'gemini-test';
    assert.equal(getAiProvider(), 'gemini');
  });

  it('reports unconfigured when no AI key exists', () => {
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_API_KEY;
    assert.equal(getAiProvider(), null);
    assert.equal(isAiConfigured(), false);
  });

  it('uses the cheap default OpenRouter model and unique fallbacks', () => {
    delete process.env.OPENROUTER_MODEL;
    delete process.env.OPENROUTER_FALLBACK_MODELS;
    assert.equal(getOpenRouterModel(), 'qwen/qwen3.7-flash');
    const fallbacks = getOpenRouterFallbackModels();
    assert.ok(fallbacks.includes('deepseek/deepseek-v4.1-flash-1214'));
    assert.equal(fallbacks.includes('qwen/qwen3.7-flash'), false);
  });
});

describe('extractJsonText', () => {
  it('unwraps fenced JSON and leaves plain JSON unchanged', () => {
    assert.equal(extractJsonText('```json\n{"ok":true}\n```'), '{"ok":true}');
    assert.equal(extractJsonText('{"reply":"hi"}'), '{"reply":"hi"}');
    assert.equal(extractJsonText(''), '');
  });
});
