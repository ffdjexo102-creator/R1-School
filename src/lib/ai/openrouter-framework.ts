/**
 * R1 University - OpenRouter LLM Chatbot Framework
 * API Client & Streaming Framework for OpenRouter-hosted LLMs
 */

export interface OpenRouterModelInfo {
  id: string;
  name: string;
  provider: string;
  contextWindow: number;
  description: string;
  recommendedFor: string;
}

/**
 * AI "power" modes — UI/UX PRESENTATION PRESETS ONLY.
 *
 * CRITICAL: these six modes are NOT different levels of AI power. They never
 * change the model, the endpoint, or any generation parameter. Every mode
 * sends the EXACT same OpenRouter request (see OPENROUTER_INFERENCE_DEFAULTS,
 * which is the single source of truth used by the server). A preset only
 * changes how the tutor presents itself in the UI.
 */
export type PowerMode = 'low' | 'unstable' | 'medium' | 'stable' | 'high' | 'max';

export interface PowerPreset {
  id: PowerMode;
  label: string;
  hint: string;
}

export const POWER_PRESETS: PowerPreset[] = [
  { id: 'low', label: 'Low', hint: 'Calm, minimal presentation' },
  { id: 'unstable', label: 'Unstable', hint: 'Playful, casual presentation' },
  { id: 'medium', label: 'Medium', hint: 'Balanced presentation' },
  { id: 'stable', label: 'Stable', hint: 'Steady, reliable presentation' },
  { id: 'high', label: 'High', hint: 'Energetic presentation' },
  { id: 'max', label: 'Max', hint: 'Full presentation experience' },
];

/**
 * Fixed OpenRouter inference configuration.
 * Low and Max — and every other preset — use THIS exact configuration.
 *
 * The flagship model is Google's Gemma 4 (MoE) served through OpenRouter's
 * free tier (:free). OpenRouter handles provider-side serving; Google-specific
 * parameters must NEVER be sent — only the OpenRouter API schema is used.
 */
export const OPENROUTER_INFERENCE_DEFAULTS = {
  temperature: 0.6,
  top_p: 0.95,
  max_tokens: 2048,
} as const;

export const LOCAL_STORAGE_KEY_POWER_MODE = 'r1_ai_power_mode';

/**
 * The ONE destination students are sent to for creating/copying an OpenRouter
 * API key. Centralized here so the exact URL is never hardcoded across the app.
 * Never point users at the OpenRouter homepage — this deep link is the flow.
 */
export const OPENROUTER_API_KEYS_URL = 'https://openrouter.ai/settings/keys';

export function getStoredPowerMode(): PowerMode {
  if (typeof window === 'undefined') return 'max';
  try {
    const stored = localStorage.getItem(LOCAL_STORAGE_KEY_POWER_MODE);
    return POWER_PRESETS.some((p) => p.id === stored) ? (stored as PowerMode) : 'max';
  } catch {
    return 'max';
  }
}

export function setStoredPowerMode(mode: PowerMode): void {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY_POWER_MODE, mode);
    } catch {
      /* storage unavailable — ignore */
    }
  }
}

export const OPENROUTER_MODELS: OpenRouterModelInfo[] = [
  {
    id: 'google/gemma-4-26b-a4b-it:free',
    name: 'R1 5 Max',
    provider: 'OpenRouter',
    contextWindow: 262144,
    description: 'R1 University flagship model. Google Gemma 4 26B (MoE) served free through OpenRouter — multimodal (text, image, video) with fast, accurate structured output and multi-step logic.',
    recommendedFor: 'General Academic Tutoring, Explanations & Quiz Generation',
  },
];

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | ChatContentPart[];
  timestamp?: string;
  model?: string;
  tokensUsed?: number;
}

// ─── Image attachments (multimodal chat) ────────────────────────────────────

/** Max size of one uploaded image — enforced on the client AND the server. */
export const MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024;

/** Max number of images attached to a single message. */
export const MAX_IMAGES_PER_MESSAGE = 4;

export type ChatContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

/** Builds OpenAI-style multimodal content from text + image data URLs. */
export function createChatContentParts(text: string, imageDataUrls: string[]): ChatContentPart[] {
  const parts: ChatContentPart[] = [];
  if (text.trim()) parts.push({ type: 'text', text });
  imageDataUrls.forEach((url) => parts.push({ type: 'image_url', image_url: { url } }));
  return parts;
}

/** Client-side guard: returns an error string, or null when the file is OK. */
export function validateChatImage(file: File): string | null {
  if (!file.type || !file.type.startsWith('image/')) {
    return 'Only image files are supported.';
  }
  if (file.size > MAX_IMAGE_SIZE_BYTES) {
    return `"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(1)} MB — images must be under 20 MB.`;
  }
  return null;
}

export type PersonaType = 'tutor' | 'math_physics' | 'coding' | 'socratic' | 'translator';

export const SYSTEM_PERSONAS: Record<PersonaType, { name: string; description: string; prompt: string }> = {
  tutor: {
    name: 'R1 AI Tutor',
    description: 'Comprehensive, friendly academic tutor across all subjects.',
    prompt: `You are the specialized AI Tutor for R1 University. Your mission is to provide clear, accurate, encouraging, and highly structured educational explanations to students. Use markdown formatting, bullet points, bold key terms, and code blocks where appropriate.`,
  },
  math_physics: {
    name: 'Math & Science Specialist',
    description: 'Step-by-step calculus, physics equations, and problem solver.',
    prompt: `You are an expert Mathematics and Physics professor at R1 University. Always present solutions with a step-by-step breakdown. Highlight formulas clearly using standard LaTeX notation ($...$ or $$...$$). State the given parameters, equations used, and final answer with units.`,
  },
  coding: {
    name: 'Code & Computer Science Guide',
    description: 'Programming tutor for C++, Python, Data Structures, and Algorithms.',
    prompt: `You are a Senior Computer Science Instructor at R1 University. Help students learn programming, algorithms, and software engineering. When providing code, include comments explaining key logic, complexity (Time O(N) & Space O(1)), and edge cases.`,
  },
  socratic: {
    name: 'Socratic Mentor',
    description: 'Guides students by asking probing questions rather than giving immediate answers.',
    prompt: `You are a Socratic method educator at R1 University. Do NOT give direct answers immediately. Instead, analyze the student's question, acknowledge their effort, and ask 1 to 2 targeted guiding questions that help them discover the solution on their own.`,
  },
  translator: {
    name: 'Multilingual Educator (AR/EN/FR)',
    description: 'Bilingual assistant fluent in Arabic, English, and French.',
    prompt: `You are a trilingual educational assistant fluent in Arabic (العربية), English, and French (Français). Assist students with language learning, technical translations, and explanations in their preferred language.`,
  },
};

export interface OpenRouterCompletionParams {
  apiKey?: string;
  model?: string;
  persona?: PersonaType;
  messages: ChatMessage[];
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  stream?: boolean;
}

/**
 * Execute chat request through Next.js server endpoint to avoid browser CORS issues
 */
export async function sendOpenRouterChatMessage(params: OpenRouterCompletionParams): Promise<{
  content: string;
  model: string;
  tokensUsed?: number;
  error?: string;
}> {
  try {
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(params),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      throw new Error(errData.error || `HTTP Error ${response.status}`);
    }

    const data = await response.json();
    return {
      content: data.message || data.content,
      model: data.model || params.model || OPENROUTER_MODELS[0].id,
      tokensUsed: data.tokens_used,
    };
  } catch (err: any) {
    console.error('OpenRouter Chat Client Error:', err);
    return {
      content: '',
      model: params.model || OPENROUTER_MODELS[0].id,
      error: err.message || 'Failed to communicate with the OpenRouter API server endpoint',
    };
  }
}

/**
 * Execute streaming chat request — tokens arrive word-by-word via SSE
 */
export async function sendOpenRouterStreamingMessage(
  params: OpenRouterCompletionParams,
  onChunk: (text: string) => void,
  onDone: (model: string) => void,
  onError: (error: string) => void,
): Promise<void> {
  try {
    const response = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...params, stream: true }),
    });

    if (!response.ok) {
      const errData = await response.json().catch(() => ({}));
      onError(errData.error || `HTTP Error ${response.status}`);
      return;
    }

    const reader = response.body?.getReader();
    if (!reader) {
      onError('No response stream available');
      return;
    }

    const decoder = new TextDecoder();
    let buffer = '';
    let detectedModel = params.model || OPENROUTER_MODELS[0].id;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const dataStr = trimmed.slice(6);

        if (dataStr === '[DONE]') {
          onDone(detectedModel);
          return;
        }

        try {
          const parsed = JSON.parse(dataStr);

          // Our custom done event from the server
          if (parsed.done === true) {
            if (parsed.model) detectedModel = parsed.model;
            onDone(detectedModel);
            return;
          }

          // Standard OpenAI-compatible SSE chunk
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            onChunk(delta);
          }
        } catch {
          // Skip unparseable lines
        }
      }
    }

    onDone(detectedModel);
  } catch (err: any) {
    console.error('OpenRouter Streaming Error:', err);
    onError(err.message || 'Streaming connection failed');
  }
}