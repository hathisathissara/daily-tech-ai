import sharp from "sharp";

type TextLayout = {
  lines: string[];
  fontSize: number;
  lineHeight: number;
  blockHeight: number;
};

const DEFAULT_WIDTH = 1080;
const DEFAULT_HEIGHT = 1350;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeTitle(title: string): string {
  // Preserve the exact title content; only collapse incidental whitespace.
  return title.replace(/\s+/g, " ").trim();
}

function splitLongToken(token: string, maxChars: number): string[] {
  if (token.length <= maxChars) return [token];
  const parts: string[] = [];
  for (let i = 0; i < token.length; i += maxChars) {
    parts.push(token.slice(i, i + maxChars));
  }
  return parts;
}

function wrapText(title: string, maxCharsPerLine: number, maxLines: number): string[] {
  const words = normalizeTitle(title).split(" ").filter(Boolean);
  if (words.length === 0) return ["Untitled"];

  const lines: string[] = [];
  let current = "";

  const pushCurrent = () => {
    if (current) {
      lines.push(current);
      current = "";
    }
  };

  for (const rawWord of words) {
    const chunks = splitLongToken(rawWord, Math.max(8, maxCharsPerLine));
    for (const word of chunks) {
      const candidate = current ? `${current} ${word}` : word;
      if (candidate.length <= maxCharsPerLine) {
        current = candidate;
      } else {
        pushCurrent();
        if (word.length > maxCharsPerLine) {
          const hard = splitLongToken(word, maxCharsPerLine);
          for (let i = 0; i < hard.length - 1; i++) lines.push(hard[i]);
          current = hard[hard.length - 1] ?? "";
        } else {
          current = word;
        }
      }
    }
  }
  pushCurrent();

  // Never drop or rewrite words (no ellipsis). If it doesn't fit, caller scales down.
  if (lines.length > maxLines) return lines;
  return lines;
}

function estimateMaxChars(fontSize: number, maxTextWidth: number): number {
  // Average glyph width approximation for heavy sans-serif caps/lowercase mix.
  const avgGlyphWidth = fontSize * 0.56;
  return Math.max(8, Math.floor(maxTextWidth / avgGlyphWidth));
}

function computeLayout(title: string, width: number, height: number): TextLayout {
  const marginX = Math.round(width * 0.08);
  const maxTextWidth = width - marginX * 2;
  const maxBlockHeight = Math.round(height * 0.42); // allow room for long headlines
  const maxLines = 6;

  let fontSize = Math.round(width * 0.074);
  const minFontSize = Math.round(width * 0.034);

  let chosen: TextLayout | null = null;

  while (fontSize >= minFontSize) {
    const lineHeight = Math.round(fontSize * 1.18);
    const maxChars = estimateMaxChars(fontSize, maxTextWidth);
    const lines = wrapText(title, maxChars, maxLines);
    const blockHeight = lines.length * lineHeight;

    const fitsLines = lines.length <= maxLines;
    const fitsHeight = blockHeight <= maxBlockHeight;
    // Also sanity-check that no single line wildly exceeds char budget.
    const widest = lines.reduce((m, l) => Math.max(m, l.length), 0);
    const fitsWidth = widest <= maxChars + 2;

    if (fitsLines && fitsHeight && fitsWidth) {
      chosen = { lines, fontSize, lineHeight, blockHeight };
      break;
    }

    fontSize -= 2;
  }

  if (!chosen) {
    // Last resort: smallest size, allow more lines rather than truncating the title.
    const fontSizeFinal = minFontSize;
    const lineHeight = Math.round(fontSizeFinal * 1.18);
    const maxChars = estimateMaxChars(fontSizeFinal, maxTextWidth);
    // Allow extra lines at minimum size so the full title is still shown.
    const lines = wrapText(title, maxChars, 8);
    chosen = {
      lines,
      fontSize: fontSizeFinal,
      lineHeight,
      blockHeight: lines.length * lineHeight,
    };
  }

  return chosen;
}

function buildOverlaySvg(opts: {
  title: string;
  width: number;
  height: number;
}): string {
  const { width, height } = opts;
  const title = normalizeTitle(opts.title) || "Daily Tech AI";
  const marginX = Math.round(width * 0.08);
  const marginBottom = Math.round(height * 0.085);
  const layout = computeLayout(title, width, height);

  // Position block near bottom-left.
  const textBlockTop = height - marginBottom - layout.blockHeight;
  const firstBaselineY = textBlockTop + Math.round(layout.fontSize * 0.86);

  // Gradient covers bottom area behind text for readability.
  const gradientTop = Math.max(0, textBlockTop - Math.round(height * 0.2));
  const gradientHeight = height - gradientTop;

  // Accent line above title.
  const accentY = Math.max(0, textBlockTop - Math.round(layout.fontSize * 0.75));
  const accentWidth = Math.round(width * 0.16);
  const accentHeight = Math.max(4, Math.round(height * 0.006));

  const linesSvg = layout.lines
    .map((line, i) => {
      const y = firstBaselineY + i * layout.lineHeight;
      // Use the exact (normalized-whitespace) title text; no rewriting.
      return `<text x="${marginX}" y="${y}" class="headline">${escapeXml(line)}</text>`;
    })
    .join("\n    ");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <defs>
    <linearGradient id="textBackdrop" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="30%" stop-color="#000000" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.82"/>
    </linearGradient>
    <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#00E5FF"/>
      <stop offset="100%" stop-color="#2D7BFF"/>
    </linearGradient>
    <filter id="textShadow" x="-10%" y="-20%" width="130%" height="170%">
      <feDropShadow dx="0" dy="${Math.max(2, Math.round(layout.fontSize * 0.06))}" stdDeviation="${Math.max(
    2,
    Math.round(layout.fontSize * 0.06)
  )}" flood-color="#000000" flood-opacity="0.78"/>
      <feDropShadow dx="0" dy="0" stdDeviation="${Math.max(
        1,
        Math.round(layout.fontSize * 0.03)
      )}" flood-color="#001018" flood-opacity="0.5"/>
    </filter>
    <filter id="accentGlow" x="-20%" y="-200%" width="160%" height="500%">
      <feGaussianBlur stdDeviation="4" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
    <style>
      .headline {
        font-family: 'DejaVu Sans', 'Liberation Sans', 'Arial Black', 'Helvetica Neue', Arial, sans-serif;
        font-weight: 900;
        font-size: ${layout.fontSize}px;
        fill: #FFFFFF;
        letter-spacing: 0.5px;
      }
    </style>
  </defs>

  <!-- Dark gradient behind text for readability -->
  <rect x="0" y="${gradientTop}" width="${width}" height="${gradientHeight}" fill="url(#textBackdrop)"/>

  <!-- Cyan/neon accent line -->
  <rect x="${marginX}" y="${accentY}" width="${accentWidth}" height="${accentHeight}" rx="${Math.ceil(
    accentHeight / 2
  )}" fill="url(#accent)" filter="url(#accentGlow)"/>

  <!-- Headline text (exact title, no rewriting) -->
  <g filter="url(#textShadow)">
    ${linesSvg}
  </g>
</svg>`;
}

export async function overlayHeadlineOnImage(params: {
  backgroundBuffer: Buffer;
  title: string;
}): Promise<{ buffer: Buffer; mimeType: "image/jpeg"; width: number; height: number }> {
  const title = normalizeTitle(params.title);
  if (!title) {
    throw new Error("Cannot overlay an empty title on the image.");
  }

  const base = sharp(params.backgroundBuffer).rotate(); // auto-orient
  const meta = await base.metadata();
  const width = meta.width ?? DEFAULT_WIDTH;
  const height = meta.height ?? DEFAULT_HEIGHT;

  if (!width || !height) {
    throw new Error("Unable to read background image dimensions.");
  }

  const svg = buildOverlaySvg({ title, width, height });
  const svgBuffer = Buffer.from(svg);

  const composited = await sharp(params.backgroundBuffer)
    .rotate() // preserve orientation
    .composite([{ input: svgBuffer, top: 0, left: 0 }])
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();

  return { buffer: composited, mimeType: "image/jpeg", width, height };
}
