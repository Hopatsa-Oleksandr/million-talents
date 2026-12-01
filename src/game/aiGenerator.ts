import { BUILTIN_QUESTIONS } from './questions';
import { GameMode, Question, QuestionTier } from './types';

const STORAGE_KEYS = {
  PLAYED_IDS: 'mt_played_question_ids_v1',
  PLAYED_TEXTS: 'mt_played_question_texts_v1',
  CUSTOM_QUESTIONS: 'mt_custom_questions_v1',
  GEMINI_API_KEY: 'mt_gemini_api_key_v1',
} as const;

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

function safeParseJson<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function getStoredGeminiApiKey(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.GEMINI_API_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore storage errors
  }
  const envKey = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_GEMINI_API_KEY;
  return envKey ? envKey.trim() : '';
}

export function saveGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(STORAGE_KEYS.GEMINI_API_KEY, trimmed);
    } else {
      localStorage.removeItem(STORAGE_KEYS.GEMINI_API_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCustomQuestions(): Question[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.CUSTOM_QUESTIONS);
    const parsed = safeParseJson<unknown[]>(raw, []);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidQuestion);
  } catch {
    return [];
  }
}

export function getAllQuestions(): Question[] {
  const custom = getCustomQuestions();
  const seen = new Set<string>();
  const combined: Question[] = [];
  for (const q of [...BUILTIN_QUESTIONS, ...custom]) {
    const norm = normalizeQuestionText(q.question);
    if (!seen.has(norm)) {
      seen.add(norm);
      combined.push(q);
    }
  }
  return combined;
}

export function getPlayedQuestionIds(): Set<string> {
  try {
    const arr = safeParseJson<string[]>(localStorage.getItem(STORAGE_KEYS.PLAYED_IDS), []);
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

export function getPlayedQuestionTexts(): string[] {
  try {
    const arr = safeParseJson<string[]>(localStorage.getItem(STORAGE_KEYS.PLAYED_TEXTS), []);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function markQuestionsPlayed(questions: Question[]): void {
  if (!questions.length) return;
  try {
    const ids = getPlayedQuestionIds();
    const texts = new Set(getPlayedQuestionTexts());

    for (const q of questions) {
      ids.add(q.id);
      texts.add(q.question.trim());
    }

    localStorage.setItem(STORAGE_KEYS.PLAYED_IDS, JSON.stringify(Array.from(ids)));
    localStorage.setItem(STORAGE_KEYS.PLAYED_TEXTS, JSON.stringify(Array.from(texts)));
  } catch {
    // ignore storage quota errors
  }
}

export function resetPlayedHistory(): void {
  try {
    localStorage.removeItem(STORAGE_KEYS.PLAYED_IDS);
    localStorage.removeItem(STORAGE_KEYS.PLAYED_TEXTS);
  } catch {
    // ignore
  }
}

export interface QuestionPoolStats {
  total: number;
  unplayed: number;
  customCount: number;
  byTier: Record<QuestionTier, { total: number; unplayed: number }>;
}

export function getQuestionPoolStats(): QuestionPoolStats {
  const all = getAllQuestions();
  const custom = getCustomQuestions();
  const playedIds = getPlayedQuestionIds();
  const playedNormTexts = new Set(getPlayedQuestionTexts().map(normalizeQuestionText));

  const isPlayed = (q: Question) =>
    playedIds.has(q.id) || playedNormTexts.has(normalizeQuestionText(q.question));

  const byTier: Record<QuestionTier, { total: number; unplayed: number }> = {
    1: { total: 0, unplayed: 0 },
    2: { total: 0, unplayed: 0 },
    3: { total: 0, unplayed: 0 },
  };

  let unplayed = 0;
  for (const q of all) {
    byTier[q.tier].total += 1;
    if (!isPlayed(q)) {
      byTier[q.tier].unplayed += 1;
      unplayed += 1;
    }
  }

  return {
    total: all.length,
    unplayed,
    customCount: custom.length,
    byTier,
  };
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function normalizeQuestionText(text: string): string {
  return text.toLowerCase().replace(/[^a-zа-яё0-9]/gi, '').trim();
}

/**
 * Picks a balanced sequence of questions for Solo/Co-op (5+5+5 = 15)
 * or Duel (4+4+4 = 12), avoiding played questions until the tier pool is exhausted.
 */
export function selectQuestionsForGame(mode: GameMode): Question[] {
  const perTier = mode === 'duel' ? 4 : 5;
  const all = getAllQuestions();
  const playedIds = getPlayedQuestionIds();
  const playedNormTexts = new Set(getPlayedQuestionTexts().map(normalizeQuestionText));

  const isPlayed = (q: Question) =>
    playedIds.has(q.id) || playedNormTexts.has(normalizeQuestionText(q.question));

  const tiers: QuestionTier[] = [1, 2, 3];
  const selected: Question[] = [];

  for (const tier of tiers) {
    const tierPool = all.filter((q) => q.tier === tier);
    const fresh = shuffle(tierPool.filter((q) => !isPlayed(q)));
    const recycled = shuffle(tierPool.filter((q) => isPlayed(q)));

    const picked = [...fresh.slice(0, perTier)];
    if (picked.length < perTier) {
      picked.push(...recycled.slice(0, perTier - picked.length));
    }
    selected.push(...picked);
  }

  return selected;
}

export function isValidQuestion(item: unknown): item is Question {
  if (!item || typeof item !== 'object') return false;
  const q = item as Record<string, unknown>;

  if (typeof q.id !== 'string' || !q.id.trim()) return false;
  if (q.tier !== 1 && q.tier !== 2 && q.tier !== 3) return false;
  if (typeof q.category !== 'string' || !q.category.trim()) return false;
  if (typeof q.question !== 'string' || q.question.trim().length < 15) return false;
  if (!Array.isArray(q.options) || q.options.length !== 4) return false;

  const opts = q.options.map((o) => (typeof o === 'string' ? o.trim() : ''));
  if (opts.some((o) => !o)) return false;
  if (new Set(opts.map((o) => o.toLowerCase())).size !== 4) return false;

  if (
    typeof q.correctIndex !== 'number' ||
    ![0, 1, 2, 3].includes(q.correctIndex)
  ) {
    return false;
  }

  if (typeof q.scriptureRef !== 'string' || !q.scriptureRef.trim()) return false;
  if (typeof q.hintText !== 'string' || !q.hintText.trim()) return false;
  if (typeof q.explanation !== 'string' || !q.explanation.trim()) return false;

  return true;
}

export interface GenerateBatchResult {
  addedCount: number;
  skippedDuplicates: number;
  totalPool: number;
}

export async function generateQuestionsBatch(
  apiKeyInput?: string
): Promise<GenerateBatchResult> {
  const apiKey = (apiKeyInput ?? getStoredGeminiApiKey()).trim();
  if (!apiKey) {
    throw new Error(
      'Введите Gemini API-ключ в настройках, чтобы сгенерировать новый пакет вопросов.'
    );
  }

  const existing = getAllQuestions();
  const playedTexts = getPlayedQuestionTexts();

  // Provide recent/existing question summaries so Gemini does not repeat topics
  const avoidList = Array.from(
    new Set([
      ...existing.map((q) => `${q.scriptureRef}: ${q.question}`),
      ...playedTexts,
    ])
  )
    .slice(0, 90)
    .join('\n- ');

  const systemInstruction = `Ты — богослов, библеист протестантской традиции и автор вопросов элитной телеигры «Миллион Талантов».
ТРЕБОВАНИЯ (СТРОГО):
1. Используй ИСКЛЮЧИТЕЛЬНО 66 канонических книг Библии (протестантский канон). КАТЕГОРИЧЕСКИ ЗАПРЕЩЕНЫ неканонические/апокрифические книги (Товит, Иудифь, Маккавейские, Премудрость Соломона, Сирах, Варух и т.д.).
2. Все имена, географические названия, термины и цитаты — строго по русскому Синодальному переводу.
3. Аудитория: взрослые христиане 20–50 лет. Вопросы должны быть глубокими, логичными, на знание контекста, географии, ремёсел, хронологии, пророчеств, притч, Посланий и связей Ветхого и Нового Завета. Никаких примитивных вопросов.
4. У каждого вопроса ровно 4 правдоподобных варианта ответа и строго 1 однозначный правильный ответ (correctIndex: 0, 1, 2 или 3). Распределяй correctIndex равномерно между 0, 1, 2 и 3.
5. Сгенерируй ровно 15 новых вопросов: 5 вопросов tier 1 (уверенная база), 5 вопросов tier 2 (глубокое чтение), 5 вопросов tier 3 (богословский/исторический уровень знатоков).
6. Категории: "Люди", "География", "Послания", "Ветхий Завет", "Быт и образы", "Притчи".
7. hintText — деликатная наводка для подсказки «Конкорданция» (книга/глава или контекст БЕЗ прямого спойлера ответа).
8. explanation — 1–2 содержательных предложения разбора после ответа.
9. Верни СТРОГО валидный JSON-массив из 15 объектов без markdown-обёрток.`;

  const userPrompt = `Сгенерируй новый пакет из 15 уникальных библейских вопросов (5 tier 1, 5 tier 2, 5 tier 3) в формате JSON-массива.
НЕ ПОВТОРЯЙ темы, сюжеты и вопросы из этого списка уже существующих/сыгранных вопросов:
- ${avoidList}

Формат каждого элемента массива:
{
  "id": "ai-<уникальный-идентификатор>",
  "tier": 1 | 2 | 3,
  "category": "Люди" | "География" | "Послания" | "Ветхий Завет" | "Быт и образы" | "Притчи",
  "question": "Текст вопроса на русском?",
  "options": ["Вариант 1", "Вариант 2", "Вариант 3", "Вариант 4"],
  "correctIndex": 0,
  "scriptureRef": "Точная ссылка, напр. Деян. 18:2–3",
  "hintText": "Деликатная наводка без спойлера",
  "explanation": "1–2 сильных предложения пояснения."
}`;

  const response = await fetch(
    `${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemInstruction }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: userPrompt }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.75,
        },
      }),
    }
  );

  if (!response.ok) {
    let errorMsg = `Ошибка Gemini API (HTTP ${response.status})`;
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string };
      };
      if (errJson?.error?.message) {
        errorMsg = errJson.error.message;
      }
    } catch {
      // ignore json parse error
    }
    throw new Error(errorMsg);
  }

  const data = (await response.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!rawText) {
    throw new Error('Gemini API вернул пустой ответ. Попробуйте ещё раз.');
  }

  let parsed: unknown;
  try {
    const cleaned = rawText
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('Не удалось разобрать JSON-ответ от Gemini API.');
  }

  const rawArray = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as { questions?: unknown[] }).questions)
      ? (parsed as { questions: unknown[] }).questions
      : null;

  if (!rawArray) {
    throw new Error('Ожидался JSON-массив вопросов от Gemini API.');
  }

  const existingNorms = new Set(existing.map((q) => normalizeQuestionText(q.question)));
  const currentCustom = getCustomQuestions();
  const added: Question[] = [];
  let skippedDuplicates = 0;

  const stamp = Date.now().toString(36);

  rawArray.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const candidate = {
      ...(entry as Record<string, unknown>),
      id: `ai-${stamp}-${idx}`,
    };
    if (!isValidQuestion(candidate)) return;

    const norm = normalizeQuestionText(candidate.question);
    if (existingNorms.has(norm)) {
      skippedDuplicates += 1;
      return;
    }

    existingNorms.add(norm);
    added.push({
      id: candidate.id,
      tier: candidate.tier,
      category: candidate.category.trim(),
      question: candidate.question.trim(),
      options: [
        candidate.options[0].trim(),
        candidate.options[1].trim(),
        candidate.options[2].trim(),
        candidate.options[3].trim(),
      ],
      correctIndex: candidate.correctIndex,
      scriptureRef: candidate.scriptureRef.trim(),
      hintText: candidate.hintText.trim(),
      explanation: candidate.explanation.trim(),
    });
  });

  if (added.length === 0) {
    throw new Error(
      'Не удалось добавить новые уникальные вопросы (все оказались дублями или не прошли проверку схемы).'
    );
  }

  try {
    localStorage.setItem(
      STORAGE_KEYS.CUSTOM_QUESTIONS,
      JSON.stringify([...currentCustom, ...added])
    );
  } catch {
    throw new Error('Недостаточно места в памяти браузера для сохранения новых вопросов.');
  }

  return {
    addedCount: added.length,
    skippedDuplicates,
    totalPool: getAllQuestions().length,
  };
}
