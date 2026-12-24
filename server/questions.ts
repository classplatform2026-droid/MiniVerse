import fs from 'node:fs';
import path from 'node:path';

export interface QuizQuestionItem {
  id: string;
  category: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
}

interface RawQuizQuestion {
  id: number | string;
  category: string;
  question: string;
  options: string[];
  answer: number;
}

function loadQuizQuestions(): QuizQuestionItem[] {
  const candidates = [
    path.resolve(process.cwd(), 'public/assets/aistudio/quiz-questions_db585cc8.json'),
    path.resolve(process.cwd(), 'dist/assets/aistudio/quiz-questions_db585cc8.json'),
  ];

  for (const filePath of candidates) {
    if (!fs.existsSync(filePath)) continue;
    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) continue;

      const valid: QuizQuestionItem[] = [];
      for (const item of parsed as RawQuizQuestion[]) {
        if (
          !item ||
          typeof item.question !== 'string' ||
          typeof item.category !== 'string' ||
          !Array.isArray(item.options) ||
          item.options.length !== 4 ||
          item.options.some((opt) => typeof opt !== 'string') ||
          !Number.isInteger(item.answer) ||
          item.answer < 0 ||
          item.answer > 3
        ) {
          continue;
        }
        valid.push({
          id: `bn-${item.id}`,
          category: item.category.trim(),
          question: item.question.trim(),
          options: [
            item.options[0].trim(),
            item.options[1].trim(),
            item.options[2].trim(),
            item.options[3].trim(),
          ],
          correctIndex: item.answer as 0 | 1 | 2 | 3,
        });
      }

      if (valid.length > 0) {
        return valid;
      }
    } catch {
      // try next candidate
    }
  }

  return [];
}

export const QUIZ_QUESTION_BANK: QuizQuestionItem[] = loadQuizQuestions();

export function pickRandomQuestions(count: number): QuizQuestionItem[] {
  const pool = [...QUIZ_QUESTION_BANK];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.min(count, pool.length));
}
