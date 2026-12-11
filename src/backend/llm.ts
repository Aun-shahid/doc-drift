import { chat } from '@forge/llm';
import type { LlmCall } from '../core/analysis';

/** Forge LLM (Atlassian-hosted Claude). No API keys, and the app stays on Atlassian infrastructure. */
export function forgeLlm(model: string): LlmCall {
  return async ({ system, user }) => {
    const res = await chat({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_completion_tokens: 4000,
    });
    const content = res.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.map((part) => part.text ?? '').join('');
    return '';
  };
}
