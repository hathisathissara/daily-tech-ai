export const MAX_IMAGE_PROMPT_CHARS = 700;

const NO_TEXT_DIRECTIVE =
  "No text, no letters, no words, no numbers, no typography, no captions, no labels, no watermarks, no logos, no brand marks, no UI screenshots with readable text.";
const NO_TEXT_DIRECTIVE_SHORT = "No text, logos, watermarks, or UI text.";

const FALLBACK_IMAGE_PROMPT =
  "Premium dark technology editorial background showing an abstract AI innovation scene, cinematic 3D composition with clear lower-third negative space, subtle cyan and neon-blue lighting, clean professional atmosphere. No text, logos, watermarks, or UI text.";

export function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function trimToBoundary(value: string, max: number): string {
  const normalized = normalizeWhitespace(value);
  if (normalized.length <= max) return normalized;
  if (max <= 0) return "";
  const slice = normalized.slice(0, max + 1);
  // Prefer sentence/clause boundary, then word boundary.
  const punctuationMatch = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("; "),
    slice.lastIndexOf(", "),
    slice.lastIndexOf(": "),
    slice.lastIndexOf(" - ")
  );
  const minAcceptable = Math.floor(max * 0.6);
  if (punctuationMatch >= minAcceptable) {
    return slice.slice(0, punctuationMatch).trim().replace(/[,:;\-\s]+$/, "") + ".";
  }
  const lastSpace = slice.lastIndexOf(" ");
  if (lastSpace >= minAcceptable) {
    return slice.slice(0, lastSpace).trim().replace(/[,:;\-\s]+$/, "");
  }
  // Last-resort hard cap at a word-safe point; avoids cutting mid-surrogate by using code points.
  const chars = Array.from(normalized);
  return chars.slice(0, max).join("").trim().replace(/[,:;\-\s]+$/, "");
}

function ensureSentence(value: string): string {
  const v = normalizeWhitespace(value).replace(/[.!\s]+$/, "");
  return v ? `${v}.` : "";
}

function joinParts(parts: string[]): string {
  return normalizeWhitespace(parts.filter(Boolean).join(" "));
}

/**
 * Compacts a prompt to <= max chars while preserving the most important info.
 * Priority (kept first): subject/tech concept + scene/composition, style directive,
 * lighting/colors/atmosphere, negative instructions.
 * Does NOT blindly substring the original prompt; it rebuilds/shortens by segments.
 */
export function compactImagePrompt(params: {
  subject: string;
  styleDirective?: string;
  composition?: string;
  atmosphere?: string;
  negative?: string;
  maxChars?: number;
}): string {
  const maxChars = params.maxChars ?? MAX_IMAGE_PROMPT_CHARS;
  const subject = normalizeWhitespace(params.subject);
  const style = normalizeWhitespace(params.styleDirective || "");
  const composition = normalizeWhitespace(
    params.composition || "Vertical 4:5 composition with clear lower-third negative space for a headline overlay."
  );
  const atmosphere = normalizeWhitespace(
    params.atmosphere || "Subtle cyan and neon-blue accents, cinematic lighting, premium dark tech mood."
  );
  const negative = normalizeWhitespace(params.negative || NO_TEXT_DIRECTIVE);

  if (!subject) return FALLBACK_IMAGE_PROMPT.slice(0, maxChars);

  // Try progressively dropping/shortening lower-priority segments.
  const candidates: string[] = [
    joinParts([ensureSentence(`Background scene only: ${subject}`), ensureSentence(style), ensureSentence(composition), ensureSentence(atmosphere), negative]),
    joinParts([ensureSentence(`Background scene only: ${subject}`), ensureSentence(style), ensureSentence(composition), ensureSentence(atmosphere), NO_TEXT_DIRECTIVE_SHORT]),
    joinParts([ensureSentence(`Background scene only: ${subject}`), ensureSentence(style), ensureSentence("Vertical 4:5 composition with clear lower-third space."), ensureSentence("Dark premium tech mood, cyan/neon-blue accents."), NO_TEXT_DIRECTIVE_SHORT]),
    joinParts([ensureSentence(`Background scene only: ${subject}`), ensureSentence(trimToBoundary(style, 160)), ensureSentence("Vertical 4:5 composition, clear lower-third space."), NO_TEXT_DIRECTIVE_SHORT]),
    joinParts([ensureSentence(`Background scene only: ${subject}`), ensureSentence("Vertical 4:5 dark tech scene, clear lower-third space, cyan/neon-blue accents."), NO_TEXT_DIRECTIVE_SHORT]),
    joinParts([ensureSentence(`Background scene only: ${trimToBoundary(subject, 420)}`), NO_TEXT_DIRECTIVE_SHORT]),
  ];

  for (const candidate of candidates) {
    const normalized = normalizeWhitespace(candidate);
    if (normalized.length <= maxChars) return normalized;
  }

  // Final safe guard: trim subject at boundary and keep minimal negative instruction.
  const minimalNegative = NO_TEXT_DIRECTIVE_SHORT;
  const availableForSubject = maxChars - minimalNegative.length - 2;
  const subjectOnly = trimToBoundary(`Background scene only: ${subject}`, Math.max(40, availableForSubject));
  const finalPrompt = joinParts([ensureSentence(subjectOnly), minimalNegative]);
  return finalPrompt.length <= maxChars ? finalPrompt : trimToBoundary(finalPrompt, maxChars);
}

/**
 * Normalizes/compacts an already-generated prompt string (from the AI model).
 * Preserves the original content as much as possible, but guarantees <= max chars.
 */
export function normalizeGeneratedImagePrompt(prompt: unknown, maxChars = MAX_IMAGE_PROMPT_CHARS): string {
  const raw = typeof prompt === "string" ? normalizeWhitespace(prompt) : "";
  if (!raw) return FALLBACK_IMAGE_PROMPT;

  // Remove duplicated no-text directives to save space.
  let cleaned = raw
    .replace(/\b(no text[^.]*\.)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) cleaned = raw;

  // Ensure a short no-text directive is present.
  const withNegative = /no text|no letters|no words|no watermark|no logo/i.test(cleaned)
    ? cleaned
    : joinParts([ensureSentence(cleaned), NO_TEXT_DIRECTIVE_SHORT]);

  if (withNegative.length <= maxChars) return withNegative;

  // Smart compaction: keep the beginning (subject/scene usually first) and append short negative instruction.
  const negative = NO_TEXT_DIRECTIVE_SHORT;
  const available = maxChars - negative.length - 1;
  const trimmed = trimToBoundary(cleaned, Math.max(60, available));
  const result = joinParts([ensureSentence(trimmed), negative]);
  if (result.length <= maxChars) return result;
  return trimToBoundary(result, maxChars);
}

export function getImagePromptFallback(): string {
  return FALLBACK_IMAGE_PROMPT;
}
