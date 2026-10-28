'use client';
import { photoSource } from '@/lib/photo-reference';

type Viewport = { x: number; y: number; zoom: number };
type ExportNode = {
  id: string;
  position: { x: number; y: number };
  data: { name: string; hasPhoto: boolean; photoRef?: string; version: number };
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const clip = (text: string, max: number) =>
  Array.from(text).length > max
    ? `${Array.from(text)
        .slice(0, max - 1)
        .join('')}…`
    : text;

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
  const photos = await Promise.all(visible.map((node) => photoData({ ...node.data, id: node.id })));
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
    const age = bottom?.querySelector('.member-age')?.textContent?.trim() || '';
    const years = (bottom?.textContent || '').replace(age, '').trim();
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
      `<rect x="${x}" y="${y}" width="${cardWidth}" height="${cardHeight}" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${card?.classList.contains('reference') ? 2.5 : 1}"/>`,
      `<clipPath id="${clipId}"><circle cx="${x + 44}" cy="${y + 50}" r="28"/></clipPath>`,
      photos[index]
        ? `<image href="${photos[index]}" x="${x + 16}" y="${y + 22}" width="56" height="56" clip-path="url(#${clipId})" preserveAspectRatio="xMidYMid slice"/>`
        : `<circle cx="${x + 44}" cy="${y + 50}" r="28" fill="${stroke}"/><text x="${x + 44}" y="${y + 57}" text-anchor="middle" font-size="20" fill="${ink}">${escape(initials)}</text>`,
      `<text x="${x + 84}" y="${y + 44}" font-size="16" font-weight="700" fill="${ink}">${escape(clip(node.data.name, 24))}</text>`,
      `<text x="${x + 84}" y="${y + 66}" font-size="13" fill="${muted}">${escape(clip(text('.member-identity span'), 30))}</text>`,
      `<line x1="${x + 16}" x2="${x + cardWidth - 16}" y1="${y + 132}" y2="${y + 132}" stroke="${stroke}"/>`,
      `<text x="${x + 16}" y="${y + 158}" font-size="12" fill="${muted}">${escape(clip(years, 34))}</text>`,
      `<text x="${x + 16}" y="${y + 178}" font-size="12" fill="${muted}">${escape(clip(age, 30))}</text>`,
      `<text x="${x + cardWidth - 16}" y="${y + 184}" text-anchor="end" font-size="12" fill="${muted}">${escape(clip(text('.level-badge'), 30))}</text>`,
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
