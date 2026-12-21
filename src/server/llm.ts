import { config, type LLMConfig } from './env.js';

export interface LLMToolDef {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
    extra_content?: Record<string, unknown>;
  }>;
}

export interface LLMResponse {
  content: string | null;
  tool_calls: Array<{
    id: string;
    name: string;
    arguments: Record<string, unknown>;
    extra_content?: Record<string, unknown>;
  }>;
  prompt_tokens: number;
  completion_tokens: number;
  cost_usd: number;
  model: string;
  provider: string;
}

export async function callOpenAICompatibleLLM(
  messages: LLMMessage[],
  tools: LLMToolDef[],
  llmConfig: LLMConfig | null = config.llm
): Promise<LLMResponse> {
  if (!llmConfig) {
    throw new Error('No LLM API key configured');
  }

  const endpoint = `${llmConfig.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${llmConfig.apiKey}`,
  };
  if (llmConfig.provider === 'openrouter') {
    headers['HTTP-Referer'] = 'https://twiggy-genie.local';
    headers['X-Title'] = 'Twiggy Genie';
  }

  const body: Record<string, unknown> = {
    model: llmConfig.model,
    messages,
    temperature: 0.2,
  };
  if (tools.length > 0) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }

  let res: Response | null = null;
  let lastErrText = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
    } catch (err) {
      lastErrText = err instanceof Error ? err.message : String(err);
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      throw new Error(`LLM request failed/timed out: ${lastErrText.slice(0, 300)}`);
    }
    if (res.ok) break;
    lastErrText = await res.text();
    if ((res.status === 429 || res.status === 503) && attempt === 0) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }
    throw new Error(`LLM API error (${res.status}): ${lastErrText.slice(0, 400)}`);
  }
  if (!res || !res.ok) {
    throw new Error(`LLM API error: ${lastErrText.slice(0, 400)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id?: string;
          function?: { name: string; arguments: string };
          extra_content?: Record<string, unknown>;
        }>;
      };
    }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    model?: string;
  };

  const msg = data.choices?.[0]?.message;
  const toolCalls = (msg?.tool_calls || []).map((tc, i) => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(tc.function?.arguments || '{}');
    } catch {
      parsed = {};
    }
    return {
      id: tc.id || `call_${Date.now()}_${i}`,
      name: tc.function?.name || '',
      arguments: parsed,
      ...(tc.extra_content ? { extra_content: tc.extra_content } : {}),
    };
  });

  const prompt_tokens = data.usage?.prompt_tokens ?? 0;
  const completion_tokens = data.usage?.completion_tokens ?? 0;
  const cost_usd =
    (prompt_tokens / 1_000_000) * llmConfig.inputCostPer1M +
    (completion_tokens / 1_000_000) * llmConfig.outputCostPer1M;

  return {
    content: msg?.content ?? null,
    tool_calls: toolCalls,
    prompt_tokens,
    completion_tokens,
    cost_usd,
    model: data.model || llmConfig.model,
    provider: llmConfig.provider,
  };
}
