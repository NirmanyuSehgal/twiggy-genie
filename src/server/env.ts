import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config();

export interface LLMConfig {
  provider: 'gemini' | 'groq' | 'openrouter' | 'openai' | 'custom';
  apiKey: string;
  baseUrl: string;
  model: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
}

function buildLLMChain(): LLMConfig[] {
  const explicitProvider = (process.env.LLM_PROVIDER || '').toLowerCase();
  const explicitModel = process.env.LLM_MODEL || '';

  const geminiKey = process.env.GEMINI_API_KEY || '';
  const groqKey = process.env.GROQ_API_KEY || '';
  const openrouterKey = process.env.OPENROUTER_API_KEY || '';
  const openaiKey = process.env.OPENAI_API_KEY || process.env.LLM_API_KEY || '';

  const candidates: LLMConfig[] = [];

  const isGeminiModel = (m: string) => /gemini/i.test(m);
  const isGroqModel = (m: string) => /(llama|gpt-oss|qwen|mixtral|gemma|deepseek)/i.test(m);

  if (groqKey) {
    const model =
      process.env.GROQ_MODEL ||
      (explicitProvider === 'groq' && explicitModel && isGroqModel(explicitModel) ? explicitModel : 'openai/gpt-oss-120b');
    candidates.push({
      provider: 'groq',
      apiKey: groqKey,
      baseUrl: process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1',
      model,
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    });
  }

  if (geminiKey) {
    const model =
      process.env.GEMINI_MODEL ||
      (explicitProvider === 'gemini' && explicitModel && isGeminiModel(explicitModel) ? explicitModel : 'gemini-flash-lite-latest');
    candidates.push({
      provider: 'gemini',
      apiKey: geminiKey,
      baseUrl: process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai',
      model,
      inputCostPer1M: 0.1,
      outputCostPer1M: 0.4,
    });
  }

  if (openrouterKey) {
    candidates.push({
      provider: 'openrouter',
      apiKey: openrouterKey,
      baseUrl: process.env.OPENROUTER_BASE_URL || 'https://openrouter.ai/api/v1',
      model: process.env.OPENROUTER_MODEL || (explicitProvider === 'openrouter' && explicitModel ? explicitModel : 'google/gemini-2.5-flash'),
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    });
  }

  if (openaiKey) {
    candidates.push({
      provider: explicitProvider === 'custom' ? 'custom' : 'openai',
      apiKey: openaiKey,
      baseUrl: process.env.LLM_BASE_URL || 'https://api.openai.com/v1',
      model: process.env.OPENAI_MODEL || (explicitProvider === 'openai' && explicitModel ? explicitModel : 'gpt-4o-mini'),
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    });
  }

  if (explicitProvider) {
    candidates.sort((a, b) => (a.provider === explicitProvider ? -1 : b.provider === explicitProvider ? 1 : 0));
  }

  return candidates;
}

const llmChain = buildLLMChain();

export const config = {
  port: Number(process.env.PORT || 3001),
  databasePath: path.resolve(process.cwd(), process.env.DATABASE_PATH || './data/twiggy.db'),
  datasetDir: path.resolve(process.cwd(), process.env.DATASET_DIR || './twiggy_genie_v1'),
  orderSimulatorIntervalMs: Number(process.env.ORDER_SIMULATOR_INTERVAL_MS || 15000),
  enableOrderSimulator: process.env.ENABLE_ORDER_SIMULATOR !== 'false',
  confirmationTtlSeconds: Number(process.env.CONFIRMATION_TTL_SECONDS || 300),
  highValueThresholdInr: Number(process.env.HIGH_VALUE_THRESHOLD_INR || 2000),
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS || 30),
  llm: llmChain[0] || null,
  llmChain,
};
