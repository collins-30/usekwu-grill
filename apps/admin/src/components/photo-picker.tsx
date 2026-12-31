'use client';

import { ImagePlus, LoaderCircle, Trash2, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { Button, ErrorBox, Input, buttonClass } from '@/components/ui';
import { describeError, uploadImage } from '@/lib/api';

/** Longest side after shrinking. The app shows photos at most about 400px wide (x3 screens). */
const MAX_SIDE = 1600;
/** Must stay under the API's 2 MB limit. */
const MAX_BYTES = 1.8 * 1024 * 1024;

/**
 * Shrinks a photo in the browser and turns it into a JPEG, so a 6 MB phone picture uploads
 * as a few hundred KB. Also applies the phone's rotation and flattens transparency on white.
 */
async function shrinkPhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    throw new Error('That file is not a photo. Choose a JPEG, PNG or WebP picture.');
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(
      'This browser cannot open that photo. iPhone (HEIC) photos: export or share it as JPEG first.',
    );
  }

  for (const [side, quality] of [
    [MAX_SIDE, 0.85],
    [1200, 0.75],
    [1000, 0.65],
  ] as const) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (blob && blob.size <= MAX_BYTES) {
      bitmap.close();
      return blob;
    }
  }
  bitmap.close();
  throw new Error('That photo is too large even after shrinking. Try a smaller one.');
}

/**
 * The dish photo: upload from the computer (or drag one in), see it the way the app shows it
 * (a 4:3 frame, edges cropped), replace or remove it. A pasted link still works.
 */
export function PhotoPicker({
  value,
  onChange,
  onBusyChange,
}: {
  value: string;
  onChange: (url: string) => void;
  /** True while a photo is uploading, so the form can wait before saving. */
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [broken, setBroken] = useState(false);

  async function handleFile(file: File | undefined) {
    if (!file || busy) return;
    setError(null);
    setBusy(true);
    onBusyChange?.(true);
    try {
      const photo = await shrinkPhoto(file);
      const image = await uploadImage(photo);
      setBroken(false);
      onChange(image.url);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  const hasPhoto = value.trim() !== '';

  return (
    <div className="space-y-3">
      <span className="text-sm font-semibold text-ink">Photo (optional)</span>
      <div className="flex flex-wrap items-start gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void handleFile(e.dataTransfer.files[0]);
          }}
          className={`relative aspect-[4/3] w-64 overflow-hidden rounded-2xl border-2 ${
            dragging ? 'border-forest-500 bg-forest-500/10' : 'border-dashed border-forest-900/15'
          } bg-cream-50`}
        >
          {hasPhoto && !broken ? (
            // A plain <img>: the photo can come from any https address.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={value}
              alt="Dish photo as it will appear in the app"
              className="h-full w-full object-cover"
              onError={() => setBroken(true)}
            />
          ) : (
            <label
              htmlFor={inputId}
              className="flex h-full w-full cursor-pointer flex-col items-center justify-center gap-2 p-4 text-center text-sm text-ink-muted"
            >
              <ImagePlus aria-hidden className="h-8 w-8" />
              {broken ? 'This link does not open a photo.' : 'Drop a photo here or click to choose'}
            </label>
          )}
          {busy && (
            <div className="absolute inset-0 flex items-center justify-center gap-2 bg-white/80 text-sm font-semibold text-ink">
              <LoaderCircle aria-hidden className="h-5 w-5 animate-spin" />
              Uploading…
            </div>
          )}
        </div>

        <div className="space-y-2">
          <input
            ref={fileInput}
            id={inputId}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="sr-only"
            disabled={busy}
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
          <label
            htmlFor={inputId}
            aria-disabled={busy}
            className={buttonClass(
              'secondary',
              busy ? 'pointer-events-none opacity-50' : 'cursor-pointer',
            )}
          >
            <Upload aria-hidden className="h-4 w-4" />
            {hasPhoto ? 'Change photo' : 'Upload photo'}
          </label>
          {hasPhoto && (
            <Button
              variant="danger"
              disabled={busy}
              onClick={() => {
                setBroken(false);
                onChange('');
              }}
            >
              <Trash2 aria-hidden className="h-4 w-4" />
              Remove photo
            </Button>
          )}
          <p className="max-w-56 text-xs text-ink-muted">
            Landscape works best. The app crops to this frame, so keep the food in the middle. Big
            photos are shrunk automatically.
          </p>
        </div>
      </div>

      <ErrorBox message={error} />

      <details className="text-sm">
        <summary className="cursor-pointer text-ink-muted">Or paste a link to a photo</summary>
        <Input
          className="mt-2"
          type="url"
          placeholder="https://…"
          value={value}
          aria-label="Photo link"
          onChange={(e) => {
            setBroken(false);
            onChange(e.target.value);
          }}
        />
      </details>
    </div>
  );
}
