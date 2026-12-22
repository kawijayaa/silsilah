'use client';
import { photoSource } from '@/lib/photo-reference';

type Viewport = { x: number; y: number; zoom: number };
type ExportNode = {
  id: string;
  position: { x: number; y: number };
  data: {
    name: string;
    hasPhoto: boolean;
    photoRef?: string;
    version: number;
    repeatOf?: string;
  };
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clip = (text: string, max: number) =>
  Array.from(text).length > max
    ? `${Array.from(text)
        .slice(0, max - 1)
        .join('')}…`
    : text;

/** Words wrapped to at most `rows` lines; whatever is left over is cut with an ellipsis. */
function lines(value: string, width: number, rows: number) {
  const result: string[] = [];
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const last = result.at(-1);
    if (last !== undefined && last.length + word.length < width)
      result[result.length - 1] += ` ${word}`;
    else result.push(word);
  }
  const shown = result.slice(0, rows);
  if (result.length > rows) shown[rows - 1] += ` ${result.slice(rows).join(' ')}`;
  return shown.map((line) => clip(line, width + 1));
}

async function photoData(node: ExportNode['data'] & { id: string }) {
  if (!node.hasPhoto) return '';
  const url = node.photoRef
    ? photoSource(node.photoRef, 'thumbnail')
    : `/api/family?kind=photo&id=${encodeURIComponent(node.id)}&v=${node.version}&size=thumbnail`;
  try {
    const response = await fetch(url, { cache: 'force-cache' });
    if (!response.ok) return '';
    const blob = await response.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}

/** Draws the visible part of the graph as a standalone SVG. Only plain SVG is
 * used (no foreignObject) so the result can be rasterised without tainting. */
export async function graphViewSvg(
  container: HTMLElement,
  nodes: ExportNode[],
  viewport: Viewport,
  size: { width: number; height: number },
  cardWidth: number,
  cardHeight: number,
) {
  const left = -viewport.x / viewport.zoom,
    top = -viewport.y / viewport.zoom,
    width = size.width / viewport.zoom,
    height = size.height / viewport.zoom;
  const visible = nodes.filter(
    (node) =>
      node.position.x + cardWidth > left &&
      node.position.x < left + width &&
      node.position.y + cardHeight > top &&
      node.position.y < top + height,
  );
  const background = getComputedStyle(container).backgroundColor || '#ffffff';
  const parts: string[] = [];
  for (const path of container.querySelectorAll<SVGPathElement>(
    '.react-flow__edge:not([hidden]) path.react-flow__edge-path',
  )) {
    const style = getComputedStyle(path);
    parts.push(
      `<path d="${path.getAttribute('d')}" fill="none" stroke="${style.stroke}" stroke-width="${style.strokeWidth}" stroke-dasharray="${style.strokeDasharray === 'none' ? '' : style.strokeDasharray}" opacity="${style.opacity}"/>`,
    );
  }
  const photos = await Promise.all(
    visible.map((node) => photoData({ ...node.data, id: node.data.repeatOf || node.id })),
  );
  visible.forEach((node, index) => {
    const card = container.querySelector<HTMLElement>(
      `.react-flow__node[data-id="${CSS.escape(node.id)}"] .member-card`,
    );
    const style = card ? getComputedStyle(card) : null;
    const text = (selector: string) => card?.querySelector(selector)?.textContent?.trim() || '';
    const muted = card
      ? getComputedStyle(card.querySelector('.member-identity span') || card).color
      : '#586c60';
    const bottom = card?.querySelector('.member-bottom > span');
    const ageText = bottom?.querySelector('.member-age')?.textContent || '';
    const age = ageText
      .replace(bottom?.querySelector('.member-age .sr-only')?.textContent || '', '')
      .trim();
    const years = (bottom?.textContent || '').replace(ageText, '').trim();
    const repeat = card?.parentElement?.querySelector('.repeat-marker')?.textContent?.trim() || '';
    const { x, y } = node.position;
    const fill = style?.backgroundColor || '#ffffff',
      stroke = style?.borderTopColor || '#cfdbd0',
      ink = style?.color || '#1d2b24';
    const initials = node.data.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => Array.from(word)[0])
      .join('');
    const clipId = `avatar-${index}`;
    parts.push(
      `<g font-family="system-ui, sans-serif">`,
      `<rect x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${card?.classList.contains('reference') ? 2.5 : 1}"${node.data.repeatOf ? ' stroke-dasharray="4 3"' : ''}/>`,
      `<clipPath id="${clipId}"><circle cx="${x + 30}" cy="${y + 33}" r="19"/></clipPath>`,
      photos[index]
        ? `<image href="${photos[index]}" x="${x + 11}" y="${y + 14}" width="38" height="38" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice"/>`
        : `<circle cx="${x + 30}" cy="${y + 33}" r="19" fill="${stroke}"/><text x="${x + 30}" y="${y + 38}" text-anchor="middle" font-size="15" fill="${ink}">${escape(initials)}</text>`,
      ...lines(text('.level-badge'), 14, 2).map(
        (line, row) =>
          `<text x="${x + 57}" y="${y + 30 + row * 17}" font-size="13" font-weight="600" fill="${ink}">${escape(line)}</text>`,
      ),
      ...lines(node.data.name, 18, 3).map(
        (line, row) =>
          `<text x="${x + 11}" y="${y + 72 + row * 19}" font-size="15" font-weight="700" fill="${ink}">${escape(line)}</text>`,
      ),
      `<text x="${x + 11}" y="${y + 138}" font-size="13" fill="${muted}">${escape(clip(node.data.repeatOf ? repeat : years, 24))}</text>`,
      `<text x="${x + 11}" y="${y + 156}" font-size="13" fill="${muted}">${escape(clip(age, 24))}</text>`,
      `</g>`,
    );
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="${width}" height="${height}" fill="${background}"/>${parts.join('')}</svg>`;
}

export async function svgToPng(svg: string, width: number, height: number, scale = 2) {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Export failed'))),
      'image/png',
    ),
  );
}
