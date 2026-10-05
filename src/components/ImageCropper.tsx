'use client';
import { Button } from './ui/button';
import { Slider } from './ui/slider';
import { Label } from './ui/label';
import { Modal } from './shared';
import { useEffect, useRef, useState } from 'react';
import { cropRegion } from '@/lib/image-crop';
import { usePreferences } from './Preferences';
export default function ImageCropper({
  image,
  onApply,
  onCancel,
  onDismiss,
}: {
  image: HTMLCanvasElement;
  onApply: (photo: string) => void;
  onCancel: () => void;
  onDismiss?: () => void;
}) {
  const { t } = usePreferences();
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [zoom, setZoom] = useState(1),
    [x, setX] = useState(0.5),
    [y, setY] = useState(0.5);
  const drag = useRef<{ x: number; y: number; initialX: number; initialY: number } | null>(null);
  useEffect(() => {
    const c = canvas;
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
  }, [canvas, image, zoom, x, y]);
  return (
    <Modal title={t('Potong foto')} onClose={onDismiss || onCancel}>
      <section className="image-cropper" aria-label={t('Potong foto')}>
        <canvas
          ref={setCanvas}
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
        {[
          { label: 'Perbesar foto', value: zoom, set: setZoom, min: 1, max: 3 },
          { label: 'Posisi horizontal', value: x, set: setX, min: 0, max: 1 },
          { label: 'Posisi vertikal', value: y, set: setY, min: 0, max: 1 },
        ].map((control) => (
          <div className="crop-control" key={control.label}>
            <Label>{t(control.label)}</Label>
            <Slider
              aria-label={t(control.label)}
              min={control.min}
              max={control.max}
              step={0.01}
              value={[control.value]}
              onValueChange={(values) => control.set(values[0])}
            />
          </div>
        ))}
        <div className="request-actions">
          <Button variant="outline" type="button" className="button secondary" onClick={onCancel}>
            {t('Batal potong')}
          </Button>
          <Button
            variant="default"
            type="button"
            className="button primary"
            disabled={!canvas}
            onClick={() => onApply(canvas!.toDataURL('image/webp', 0.8))}
          >
            {t('Gunakan foto')}
          </Button>
        </div>
      </section>
    </Modal>
  );
}
