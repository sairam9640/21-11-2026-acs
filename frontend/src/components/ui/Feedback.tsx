import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { Button } from './Button.js';
import { Modal } from './Modal.js';

type ToastItem = { id: number; type: 'success' | 'error'; message: string };
type ConfirmOptions = { title: string; message: string; confirmLabel?: string; danger?: boolean };
type ConfirmRequest = ConfirmOptions & { resolve: (ok: boolean) => void };

let nextId = 1;
let pushToast: ((item: ToastItem) => void) | null = null;
let openConfirm: ((request: ConfirmRequest) => void) | null = null;

export const toast = {
  success: (message: string) => pushToast?.({ id: nextId++, type: 'success', message }),
  error: (message: string) => pushToast?.({ id: nextId++, type: 'error', message }),
};

/** Resolves true only when the person presses the confirm button. */
export const confirmDialog = (options: ConfirmOptions): Promise<boolean> =>
  new Promise((resolve) => (openConfirm ? openConfirm({ ...options, resolve }) : resolve(false)));

export const FeedbackHost: React.FC = () => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [request, setRequest] = useState<ConfirmRequest | null>(null);
  const timers = useRef<number[]>([]);

  const dismiss = (id: number) => setToasts((list) => list.filter((t) => t.id !== id));

  useEffect(() => {
    pushToast = (item) => {
      setToasts((list) => [...list.slice(-3), item]);
      timers.current.push(window.setTimeout(() => dismiss(item.id), item.type === 'error' ? 8000 : 4500));
    };
    openConfirm = (next) =>
      setRequest((current) => {
        current?.resolve(false);
        return next;
      });
    return () => {
      pushToast = null;
      openConfirm = null;
      timers.current.forEach(clearTimeout);
    };
  }, []);

  const answer = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };

  return (
    <>
      <div className="fixed top-4 right-4 z-[10001] w-[calc(100vw-2rem)] max-w-sm space-y-2" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.type === 'error' ? 'alert' : 'status'}
            className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 text-sm text-slate-700 shadow-card"
          >
            {t.type === 'error' ? (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            )}
            <span className="min-w-0 flex-1 break-words">{t.message}</span>
            <button type="button" onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-slate-400 hover:text-slate-700">
              <X className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
      <Modal isOpen={Boolean(request)} onClose={() => answer(false)} title={request?.title || ''} maxWidth="sm">
        <p className="text-sm text-slate-600">{request?.message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => answer(false)}>Cancel</Button>
          <Button variant={request?.danger ? 'danger' : 'primary'} onClick={() => answer(true)}>
            {request?.confirmLabel || 'Confirm'}
          </Button>
        </div>
      </Modal>
    </>
  );
};
