import React, { useState } from 'react';
import { Camera, X } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.js';
import { api } from '../../services/api.js';
import { toast } from '../ui/Feedback.js';
import { Modal } from '../ui/Modal.js';

const MOST = 6;
const LARGEST = 690_000;

/** Phone cameras make files of many MB: the picture is made smaller here, before it is sent. */
async function smaller(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    for (const [side, quality] of [[1600, 0.75], [1280, 0.7], [1024, 0.6], [800, 0.5]]) {
      const scale = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
      const text = canvas.toDataURL('image/jpeg', quality);
      if (text.length <= LARGEST) return text;
    }
    throw new Error('too large');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const JobPhotos: React.FC<{ photos: string[]; onChange: (photos: string[]) => void }> = ({ photos, onChange }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [busy, setBusy] = useState(false);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const made: string[] = [];
    for (const file of Array.from(files).slice(0, MOST - photos.length)) {
      try {
        made.push(await smaller(file));
      } catch {
        toast.error(tt('This picture could not be read. Take it again.', 'ఈ ఫోటో తెరవలేకపోయాం. మళ్ళీ తీయండి.'));
      }
    }
    setBusy(false);
    onChange([...photos, ...made]);
  };

  return (
    <div>
      <p className="text-xs text-slate-500">{tt('Photos of the finished work', 'పూర్తయిన పని ఫోటోలు')} ({photos.length}/{MOST})</p>
      <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
        {photos.map((photo, i) => (
          <div key={photo.slice(-60) + i} className="relative">
            <img src={photo} alt={tt(`Photo ${i + 1}`, `ఫోటో ${i + 1}`)} className="aspect-square w-full rounded-lg object-cover" />
            <button type="button" aria-label={tt(`Remove photo ${i + 1}`, `ఫోటో ${i + 1} తీసేయి`)} onClick={() => onChange(photos.filter((_, n) => n !== i))} className="absolute right-1 top-1 rounded-full bg-ink-900/80 p-1.5 text-white"><X className="h-3.5 w-3.5" /></button>
          </div>
        ))}
        {photos.length < MOST && (
          <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 text-center text-xs text-slate-600 focus-within:border-brand-600 hover:border-brand-600">
            <Camera className={`h-5 w-5 ${busy ? 'animate-pulse' : ''}`} />
            {tt('Add', 'ఫోటో పెట్టు')}
            <input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => { const input = e.target; void add(input.files).then(() => { input.value = ''; }); }} />
          </label>
        )}
      </div>
    </div>
  );
};

/** The office sees what the technician photographed. */
export const SeePhotos: React.FC<{ jobId: string; count: number }> = ({ jobId, count }) => {
  const { lang } = useLanguage();
  const tt = (en: string, te: string) => (lang === 'te' ? te : en);
  const [open, setOpen] = useState(false);
  const [photos, setPhotos] = useState<string[] | null>(null);
  const show = async () => {
    setOpen(true);
    if (photos) return;
    const res: any = await api.get(`/operator/technician-jobs/${jobId}/photos`);
    if (res.success) return setPhotos(res.photos);
    setOpen(false);
    toast.error(res.error);
  };
  return (
    <>
      <button type="button" onClick={show} className="mb-3 ml-5 inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 hover:underline"><Camera className="h-3.5 w-3.5" />{tt(`See ${count} photos`, `${count} ఫోటోలు చూడండి`)}</button>
      <Modal isOpen={open} onClose={() => setOpen(false)} title={tt('Photos of the finished work', 'పూర్తయిన పని ఫోటోలు')} maxWidth="lg">
        <div className="space-y-3">
          {!photos && <div className="h-40 animate-pulse rounded-lg bg-slate-100" />}
          {photos?.map((photo, i) => <img key={i} src={photo} alt={tt(`Photo ${i + 1}`, `ఫోటో ${i + 1}`)} className="w-full rounded-lg" />)}
        </div>
      </Modal>
    </>
  );
};
