import React, { useRef } from 'react';
import { normalizePairingCode } from '../../packages/shared/index.ts';

interface CodeInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}

export const CodeInput: React.FC<CodeInputProps> = ({ value, onChange, disabled }) => {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const chars = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

  const setChar = (idx: number, raw: string) => {
    const cleaned = normalizePairingCode(raw);
    if (!cleaned) {
      onChange(chars.map((c, i) => (i === idx ? '' : c)).join(''));
      return;
    }
    if (cleaned.length > 1) {
      onChange(cleaned.slice(0, 6));
      refs.current[Math.min(5, cleaned.length - 1)]?.focus();
      return;
    }
    const next = [...chars];
    next[idx] = cleaned;
    onChange(next.join(''));
    if (idx < 5) refs.current[idx + 1]?.focus();
  };

  const onKeyDown = (idx: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !chars[idx] && idx > 0) refs.current[idx - 1]?.focus();
    else if (e.key === 'ArrowLeft' && idx > 0) refs.current[idx - 1]?.focus();
    else if (e.key === 'ArrowRight' && idx < 5) refs.current[idx + 1]?.focus();
  };

  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = normalizePairingCode(e.clipboardData.getData('text'));
    if (pasted) {
      e.preventDefault();
      onChange(pasted.slice(0, 6));
      refs.current[Math.min(5, pasted.length - 1)]?.focus();
    }
  };

  return (
    <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-character pairing code">
      {chars.map((ch, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          type="text"
          inputMode="text"
          autoComplete="off"
          maxLength={6}
          disabled={disabled}
          value={ch}
          aria-label={`Code character ${i + 1}`}
          onChange={(e) => setChar(i, e.target.value)}
          onKeyDown={(e) => onKeyDown(i, e)}
          onPaste={onPaste}
          className="h-12 sm:h-14 w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-white dark:bg-[#0E0E0D] text-center font-mono text-xl sm:text-2xl font-semibold focus:border-[#FF4F17] focus:outline-none disabled:opacity-40"
        />
      ))}
    </div>
  );
};
