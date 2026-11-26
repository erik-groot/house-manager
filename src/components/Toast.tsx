import { useEffect, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CircleCheck } from 'lucide-react';

interface ToastMsg {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  icon?: 'check' | 'none';
}

let current: ToastMsg | null = null;
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

export function toast(text: string, action?: ToastMsg['action'], icon: ToastMsg['icon'] = 'check') {
  current = { id: Date.now(), text, action, icon };
  subs.forEach((s) => s());
  if (timer) clearTimeout(timer);
  timer = setTimeout(dismiss, action ? 5000 : 2600);
}

function dismiss() {
  current = null;
  subs.forEach((s) => s());
}

export function ToastHost() {
  const msg = useSyncExternalStore(
    (l) => {
      subs.add(l);
      return () => subs.delete(l);
    },
    () => current,
  );
  useEffect(() => () => void (timer && clearTimeout(timer)), []);
  return (
    <div className="toast-wrap" aria-live="polite">
      <AnimatePresence>
        {msg && (
          <motion.div
            key={msg.id}
            className="toast"
            initial={{ y: 30, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 20, opacity: 0, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            {msg.icon === 'check' && <CircleCheck size={20} color="#7fe0b8" strokeWidth={2.4} />}
            <span className="grow">{msg.text}</span>
            {msg.action && (
              <button
                onClick={() => {
                  msg.action!.run();
                  dismiss();
                }}
              >
                {msg.action.label}
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
