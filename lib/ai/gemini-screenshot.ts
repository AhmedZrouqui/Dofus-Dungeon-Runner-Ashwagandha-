import { DOFUS_CLASSES } from "@/lib/data/classes";
import {
  evaluateScreenshotExtraction,
  evaluateStreakFight,
  parseRawExtractionJson,
  parseStreakExtractionJson,
  type EvaluatedStreakFight,
  type ExpectedDungeonTarget,
  type ScreenshotVerification,
} from "@/lib/domain/screenshot-analysis";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_GEMINI_MODEL = "gemini-3.8-flash";

export class GeminiApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GeminiApiError";
    this.status = status;
  }
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

const EXTRACTION_PROMPT = [
  "You are reading a Dofus 3 (Unity) screenshot (may be cropped to the fight panel or full-screen with chat/HUD around it).",
  "Look for the end-of-fight summary panel titled 'Combat terminé' (French) or 'Fight ended' (English).",
  "Return strict JSON matching the schema with:",
  "- isEndOfFightScreen: true ONLY if the image actually shows a Dofus end-of-fight summary panel ('Combat terminé' / 'Fight ended'); false otherwise.",
  "- duration: fight duration in MM:SS or H:MM:SS found at the top-right of the end-of-fight window (right before the bullet/turns). null if not visible.",
  "- turns: integer number of turns shown next to the stopwatch icon right after the duration (NOT the % drop bonus and NOT any player/monster level). null if not visible.",
  "- winners: array of character names listed under 'GAGNANTS' / 'WINNERS' (one string per row, names only — do NOT include XP, Kamas, levels, or headers).",
  "- losers: array of monster names listed under 'PERDANTS' / 'LOSERS' (strip any 'Niv.XXX' / 'Lvl.XXX' suffix).",
  "- winnerLevel: integer level of the first character in 'GAGNANTS' / 'WINNERS' if visible, otherwise null.",
].join("\n");

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    isEndOfFightScreen: { type: "BOOLEAN" },
    duration: { type: "STRING", nullable: true },
    turns: { type: "INTEGER", nullable: true },
    winners: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    losers: {
      type: "ARRAY",
      items: { type: "STRING" },
    },
    winnerLevel: { type: "INTEGER", nullable: true },
  },
  required: [
    "isEndOfFightScreen",
    "duration",
    "turns",
    "winners",
    "losers",
    "winnerLevel",
  ],
};

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{
        text?: string;
      }>;
    };
  }>;
  error?: {
    message?: string;
    code?: number;
  };
}

const CLASS_SLUGS_LIST = DOFUS_CLASSES.map((c) => c.slug).join(", ");

const STREAK_PROMPT = [
  "You are analyzing 1 to 6 Dofus 3 (Unity) screenshots posted consecutively by a single Discord player.",
  "Each screenshot may be one of the 3 tabs of the 'Combat terminé' / 'Fight ended' window (or unrelated images):",
  "- Tab 'Personnage': shows 'VICTOIRE' banner, full-body character render (use it to identify detectedClass if clearly recognizable), character name, duration/turns at top-right, and enemy icons ONLY (no monster names).",
  "- Tab 'Résumé': shows 'GAGNANTS' / 'WINNERS' table (character names + level; 1 row = solo win) and 'PERDANTS' / 'LOSERS' list with exact monster/boss names (strip 'Niv.XXX' / 'Lvl.XXX').",
  "- Tab 'Statistiques': shows damage/healing numbers and duration/turns at top-right, no names.",
  "",
  "Each image is preceded by a label like 'Image 0:', 'Image 1:', etc. (0-based index).",
  "Rules:",
  "1. If multiple images show different tabs of the SAME fight (matching duration and turns), MERGE them into ONE object inside fights[] — combining winners/losers from the 'Résumé' tab with detectedClass from the 'Personnage' tab.",
  "2. Only return multiple objects in fights[] if the images clearly show DIFFERENT fights (different duration/turns or different bosses).",
  "3. Set summaryImageIndex to the 0-based index of the 'Résumé' tab image (the one showing GAGNANTS and PERDANTS with monster names). Set null if none of the images show the 'Résumé' tab.",
  "4. Set characterImageIndex to the 0-based index of the 'Personnage' tab image if present, else null.",
  `5. For detectedClass, ONLY return one of these slugs if you are reasonably confident from the character render/icon, otherwise null: ${CLASS_SLUGS_LIST}.`,
  "6. For winners: character names only (no XP, Kamas, levels, headers). For losers: monster names only (no Niv./Lvl. suffixes).",
  "7. For duration: MM:SS or H:MM:SS at top-right before turns. For turns: integer next to the stopwatch icon (NOT % bonus or player level).",
  "8. If none of the images show a Dofus end-of-fight screen, return fights: [].",
].join("\n");

const STREAK_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    fights: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          isEndOfFightScreen: { type: "BOOLEAN" },
          duration: { type: "STRING", nullable: true },
          turns: { type: "INTEGER", nullable: true },
          winners: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          losers: {
            type: "ARRAY",
            items: { type: "STRING" },
          },
          winnerLevel: { type: "INTEGER", nullable: true },
          detectedClass: { type: "STRING", nullable: true },
          summaryImageIndex: { type: "INTEGER", nullable: true },
          characterImageIndex: { type: "INTEGER", nullable: true },
        },
        required: [
          "isEndOfFightScreen",
          "duration",
          "turns",
          "winners",
          "losers",
          "winnerLevel",
          "detectedClass",
          "summaryImageIndex",
          "characterImageIndex",
        ],
      },
    },
  },
  required: ["fights"],
};

async function callGeminiParts(params: {
  apiKey: string;
  model: string;
  parts: Array<Record<string, unknown>>;
  responseSchema: Record<string, unknown>;
  timeoutMs: number;
}): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(params.model)}:generateContent`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": params.apiKey,
    },
    body: JSON.stringify({
      contents: [
        {
          parts: params.parts,
        },
      ],
      generationConfig: {
        temperature: 0,
        responseMimeType: "application/json",
        responseSchema: params.responseSchema,
      },
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!response.ok) {
    let errText = "";
    try {
      errText = await response.text();
    } catch {
      // ignore body read failures
    }
    if (response.status === 429) {
      throw new GeminiApiError(
        "Limite de requêtes Gemini atteinte. Réessaie dans quelques secondes.",
        429,
      );
    }
    throw new GeminiApiError(
      `Gemini API error (${response.status}): ${errText.slice(0, 240)}`,
      response.status,
    );
  }

  const payload = (await response.json()) as GeminiGenerateContentResponse;
  const text =
    payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";

  if (!text) {
    throw new GeminiApiError("Gemini returned an empty response.", 502);
  }

  return text;
}

async function callGeminiWithFallback(params: {
  apiKey: string;
  parts: Array<Record<string, unknown>>;
  responseSchema: Record<string, unknown>;
  timeoutMs: number;
}): Promise<{ modelUsed: string; rawText: string }> {
  let modelUsed = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;

  try {
    const rawText = await callGeminiParts({
      apiKey: params.apiKey,
      model: modelUsed,
      parts: params.parts,
      responseSchema: params.responseSchema,
      timeoutMs: params.timeoutMs,
    });
    return { modelUsed, rawText };
  } catch (err) {
    if (
      err instanceof GeminiApiError &&
      (err.status === 404 || err.status === 503) &&
      modelUsed !== FALLBACK_GEMINI_MODEL
    ) {
      modelUsed = FALLBACK_GEMINI_MODEL;
      const rawText = await callGeminiParts({
        apiKey: params.apiKey,
        model: modelUsed,
        parts: params.parts,
        responseSchema: params.responseSchema,
        timeoutMs: params.timeoutMs,
      });
      return { modelUsed, rawText };
    }
    throw err;
  }
}

export async function analyzeDofusScreenshot(params: {
  imageBytes: Uint8Array;
  mimeType: string;
  expectedDungeon: ExpectedDungeonTarget | null;
}): Promise<{ modelUsed: string; analysis: ScreenshotVerification }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiApiError("GEMINI_API_KEY is not configured.", 500);
  }

  const base64Image = Buffer.from(params.imageBytes).toString("base64");
  const { modelUsed, rawText } = await callGeminiWithFallback({
    apiKey,
    parts: [
      {
        inlineData: {
          mimeType: params.mimeType,
          data: base64Image,
        },
      },
      {
        text: EXTRACTION_PROMPT,
      },
    ],
    responseSchema: RESPONSE_SCHEMA,
    timeoutMs: 15000,
  });

  const raw = parseRawExtractionJson(rawText);
  if (!raw) {
    throw new GeminiApiError("Could not parse Gemini JSON response.", 502);
  }

  return {
    modelUsed,
    analysis: evaluateScreenshotExtraction(raw, params.expectedDungeon),
  };
}

export async function analyzeDofusStreak(params: {
  images: Array<{ bytes: Uint8Array; mimeType: string }>;
  expectedDungeon: ExpectedDungeonTarget;
}): Promise<{ modelUsed: string; fights: EvaluatedStreakFight[] }> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiApiError("GEMINI_API_KEY is not configured.", 500);
  }

  const cappedImages = params.images.slice(0, 6);
  if (cappedImages.length === 0) {
    return {
      modelUsed: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
      fights: [],
    };
  }

  const parts: Array<Record<string, unknown>> = [{ text: STREAK_PROMPT }];
  cappedImages.forEach((img, index) => {
    parts.push({ text: `Image ${index}:` });
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: Buffer.from(img.bytes).toString("base64"),
      },
    });
  });

  const { modelUsed, rawText } = await callGeminiWithFallback({
    apiKey,
    parts,
    responseSchema: STREAK_RESPONSE_SCHEMA,
    timeoutMs: 25000,
  });

  const rawFights = parseStreakExtractionJson(rawText);
  const fights = rawFights.map((raw) =>
    evaluateStreakFight(raw, params.expectedDungeon, cappedImages.length),
  );

  return { modelUsed, fights };
}
