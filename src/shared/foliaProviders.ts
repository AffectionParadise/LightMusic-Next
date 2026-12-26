import type { FoliaAiProvider } from './foliaAi'

type Preset = { label: string; endpoint: string; provider: FoliaAiProvider }

function site(label: string, endpoint: string, provider: FoliaAiProvider = 'openai'): Preset {
  return { label, endpoint: 'https://' + endpoint, provider }
}

// A preset selects transport and site only. The account determines which models exist.
export const foliaSites = [
  site('OpenAI', 'api.openai.com/v1'),
  site('Gemini', 'generativelanguage.googleapis.com/v1beta', 'gemini'),
  site('Anthropic', 'api.anthropic.com/v1', 'anthropic'),
  site('DeepSeek', 'api.deepseek.com/v1'),
  site('GLM · CN', 'open.bigmodel.cn/api/paas/v4'),
  site('GLM · Global', 'api.z.ai/api/paas/v4'),
  site('Kimi · CN', 'api.moonshot.cn/v1'),
  site('Kimi · Global', 'api.moonshot.ai/v1'),
  site('MiMo', 'api.xiaomimimo.com/v1'),
  site('Qwen · CN', 'dashscope.aliyuncs.com/compatible-mode/v1'),
  site('Qwen · SG', 'dashscope-intl.aliyuncs.com/compatible-mode/v1'),
  site('Qwen · US', 'dashscope-us.aliyuncs.com/compatible-mode/v1'),
  site('Qwen · HK', 'cn-hongkong.dashscope.aliyuncs.com/compatible-mode/v1'),
  site('TokenHub · CN', 'tokenhub.tencentmaas.com/v1'),
  site('TokenHub · Global', 'tokenhub-intl.tencentcloudmaas.com/v1')
]

export function compatibleParameters(endpoint: string, model: string, budget: number) {
  const site = foliaSites.find(x => x.endpoint === endpoint && x.provider === 'openai')?.label.split(' ')[0]
  const regular = { temperature: 0.2, max_tokens: budget }
  const limited = { max_tokens: Math.max(4096, budget), reasoning_effort: 'low' }
  const off = { max_tokens: budget, thinking: { type: 'disabled' } }
  if (site === 'OpenAI' && /^(gpt-5|o[134])/.test(model))
    return { max_completion_tokens: Math.max(4096, budget), reasoning_effort: 'low' }
  if (site === 'Qwen' && /^qwen3/i.test(model))
    return /thinking|qwen3-max-preview/i.test(model) ? limited : { ...regular, enable_thinking: false }
  if (site === 'DeepSeek' && /^deepseek-(?:v4|flash|pro)/.test(model)) return off
  if (site === 'MiMo' && /^mimo-v2\.6/.test(model)) return off
  if (site === 'TokenHub' && /^deepseek-v4/.test(model)) return off
  if (site === 'Kimi' && /^kimi-k2\./.test(model)) return { ...off, temperature: 0.6 }
  if (site === 'GLM' && /^glm-(?:4\.[56]|5)/.test(model)) return off
  return regular
}

export function geminiParameters(model: string, budget: number) {
  const thinkingConfig = /^gemini-2\.5-flash/.test(model) ? { thinkingBudget: 0 }
    : /^gemini-2\.5-pro/.test(model) ? { thinkingBudget: 128 }
    : /^gemini-3[.-]/.test(model) ? { thinkingLevel: 'LOW' } : undefined
  return { responseMimeType: 'application/json', maxOutputTokens: budget, thinkingConfig }
}
