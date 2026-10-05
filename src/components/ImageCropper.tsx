'use client';
import { useEffect, useRef, useState } from 'react';
import { cropRegion } from '@/lib/image-crop';
import { usePreferences } from './Preferences';
export default function ImageCropper({
  image,
  onApply,
  onCancel,
}: {
  image: HTMLCanvasElement;
  onApply: (photo: string) => void;
  onCancel: () => void;
}) {
  const { t } = usePreferences();
  const canvas = useRef<HTMLCanvasElement>(null);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    section.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  const [zoom, setZoom] = useState(1),
    [x, setX] = useState(0.5),
    [y, setY] = useState(0.5);
  const drag = useRef<{ x: number; y: number; initialX: number; initialY: number } | null>(null);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    const region = cropRegion(image.width, image.height, zoom, x, y);
    c.getContext('2d')!.drawImage(
      image,
      region.x,
      region.y,
      region.size,
      region.size,
      0,
      0,
      600,
      600,
    );
  }, [image, zoom, x, y]);
  return (
    <section ref={section} className="image-cropper" aria-label={t('Potong foto')}>
      <h3>{t('Potong foto')}</h3>
      <canvas
        ref={canvas}
        width={600}
        height={600}
        aria-label={t('Pratinjau potongan foto')}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, initialX: x, initialY: y };
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start) return;
          const size = cropRegion(image.width, image.height, zoom, x, y).size,
            scale = size / e.currentTarget.getBoundingClientRect().width;
          if (image.width > size)
            setX(
              Math.max(
                0,
                Math.min(
                  1,
                  start.initialX - ((e.clientX - start.x) * scale) / (image.width - size),
                ),
              ),
            );
          if (image.height > size)
            setY(
              Math.max(
                0,
                Math.min(
                  1,
                  start.initialY - ((e.clientY - start.y) * scale) / (image.height - size),
                ),
              ),
            );
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onPointerCancel={() => {
          drag.current = null;
        }}
      />
      <label>
        {t('Perbesar foto')}
        <input
          type="range"
          min="1"
          max="3"
          step="0.01"
          value={zoom}
          onChange={(e) => setZoom(Number(e.target.value))}
        />
      </label>
      <label>
        {t('Posisi horizontal')}
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={x}
          onChange={(e) => setX(Number(e.target.value))}
        />
      </label>
      <label>
        {t('Posisi vertikal')}
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={y}
          onChange={(e) => setY(Number(e.target.value))}
        />
      </label>
      <div className="request-actions">
        <button type="button" className="button secondary" onClick={onCancel}>
          {t('Batal potong')}
        </button>
        <button
          type="button"
          className="button primary"
          onClick={() => onApply(canvas.current!.toDataURL('image/webp', 0.8))}
        >
          {t('Gunakan foto')}
        </button>
      </div>
    </section>
  );
}
