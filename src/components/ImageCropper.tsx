'use client';
// Adapted from https://github.com/sujjeee/shadcn-image-cropper
import ReactCrop, { centerCrop, makeAspectCrop, type PercentCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { Button } from './ui/button';
import { Slider } from './ui/slider';
import { Label } from './ui/label';
import { Modal } from './shared';
import { useMemo, useState } from 'react';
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
  const source = useMemo(() => image.toDataURL('image/png'), [image]);
  const [crop, setCrop] = useState<PercentCrop>();
  const [error, setError] = useState('');
  const baseWidth = (Math.min(image.width, image.height) / image.width) * 100;
  const zoom = crop?.width ? Math.max(1, Math.min(3, baseWidth / crop.width)) : 1;
  const move = (axis: 'x' | 'y', value: number) =>
    setCrop((current) => {
      if (!current) return current;
      return {
        ...current,
        [axis]: value * (100 - (axis === 'x' ? current.width : current.height)),
      };
    });
  function apply() {
    if (!crop || !crop.width || !crop.height) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 600;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
      context.drawImage(
        image,
        (crop.x / 100) * image.width,
        (crop.y / 100) * image.height,
        (crop.width / 100) * image.width,
        (crop.height / 100) * image.height,
        0,
        0,
        600,
        600,
      );
      onApply(canvas.toDataURL('image/webp', 0.8));
    } catch {
      setError(t('Foto tidak dapat dibaca. Coba gambar lain.'));
    }
  }
  return (
    <Modal title={t('Potong foto')} onClose={onDismiss || onCancel}>
      <section className="image-cropper" aria-label={t('Potong foto')}>
        <ReactCrop
          crop={crop}
          aspect={1}
          keepSelection
          minWidth={24}
          minHeight={24}
          ruleOfThirds
          onChange={(_, percent) => setCrop(percent)}
          ariaLabels={{
            cropArea: t('Pratinjau potongan foto'),
            nwDragHandle: t('Ubah ukuran potongan'),
            nDragHandle: t('Ubah ukuran potongan'),
            neDragHandle: t('Ubah ukuran potongan'),
            eDragHandle: t('Ubah ukuran potongan'),
            seDragHandle: t('Ubah ukuran potongan'),
            sDragHandle: t('Ubah ukuran potongan'),
            swDragHandle: t('Ubah ukuran potongan'),
            wDragHandle: t('Ubah ukuran potongan'),
          }}
        >
          <img
            src={source}
            alt={t('Pratinjau potongan foto')}
            draggable={false}
            onLoad={() =>
              setCrop(
                centerCrop(
                  makeAspectCrop({ unit: '%', width: baseWidth }, 1, image.width, image.height),
                  image.width,
                  image.height,
                ),
              )
            }
            onError={() => setError(t('Foto tidak dapat dibaca. Coba gambar lain.'))}
          />
        </ReactCrop>
        {[
          {
            label: 'Perbesar foto',
            min: 1,
            max: 3,
            value: zoom,
            change: (value: number) =>
              setCrop((current) => {
                if (!current) return current;
                const width = baseWidth / value,
                  height = (width * image.width) / image.height;
                return {
                  ...current,
                  width,
                  height,
                  x: Math.max(0, Math.min(100 - width, current.x + (current.width - width) / 2)),
                  y: Math.max(0, Math.min(100 - height, current.y + (current.height - height) / 2)),
                };
              }),
          },
          {
            label: 'Posisi horizontal',
            min: 0,
            max: 1,
            value: crop && crop.width < 100 ? crop.x / (100 - crop.width) : 0.5,
            change: (value: number) => move('x', value),
          },
          {
            label: 'Posisi vertikal',
            min: 0,
            max: 1,
            value: crop && crop.height < 100 ? crop.y / (100 - crop.height) : 0.5,
            change: (value: number) => move('y', value),
          },
        ].map((control) => (
          <div className="crop-control" key={control.label}>
            <Label>{t(control.label)}</Label>
            <Slider
              aria-label={t(control.label)}
              min={control.min}
              max={control.max}
              step={0.01}
              value={[control.value]}
              disabled={!crop}
              onValueChange={(values) => control.change(values[0])}
            />
          </div>
        ))}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="request-actions">
          <Button variant="outline" type="button" onClick={onCancel}>
            {t('Batal potong')}
          </Button>
          <Button type="button" disabled={!crop?.width || !crop.height || !!error} onClick={apply}>
            {t('Gunakan foto')}
          </Button>
        </div>
      </section>
    </Modal>
  );
}
