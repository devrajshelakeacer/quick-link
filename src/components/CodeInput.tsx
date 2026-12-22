import React, { useRef } from 'react';
import { normalizePairingCode } from '../../packages/shared/index.ts';

interface CodeInputProps {
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
  idPrefix?: string;
}

/**
 * Tactile 6-slot OTP-style pairing code input supporting typing, backspace navigation,
 * and full 6-character clipboard paste.
 */
export const CodeInput: React.FC<CodeInputProps> = ({ value, onChange, disabled, idPrefix = 'code' }) => {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const chars = Array.from({ length: 6 }, (_, i) => value[i] ?? '');

  const setChar = (index: number, raw: string) => {
    const cleaned = normalizePairingCode(raw);
    if (!cleaned) {
      const next = chars.map((c, i) => (i === index ? '' : c)).join('');
      onChange(next);
      return;
    }
    if (cleaned.length > 1) {
      onChange(cleaned.slice(0, 6));
      const focusIdx = Math.min(5, cleaned.length - 1);
      refs.current[focusIdx]?.focus();
      return;
    }
    const nextArr = [...chars];
    nextArr[index] = cleaned;
    onChange(nextArr.join(''));
    if (index < 5) {
      refs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !chars[index] && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      refs.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = normalizePairingCode(e.clipboardData.getData('text'));
    if (pasted) {
      e.preventDefault();
      onChange(pasted.slice(0, 6));
      refs.current[Math.min(5, pasted.length - 1)]?.focus();
    }
  };

  return (
    <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-character pairing code">
      {chars.map((ch, idx) => (
        <input
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          id={`${idPrefix}-${idx}`}
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={6}
          disabled={disabled}
          value={ch}
          aria-label={`Code character ${idx + 1}`}
          onChange={(e) => setChar(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          className="h-12 sm:h-14 w-full border border-[#111110]/30 dark:border-[#F2F1EC]/25 bg-[#FFFFFF] dark:bg-[#0E0E0D] text-center font-mono text-xl sm:text-2xl font-semibold text-[#111110] dark:text-[#F2F1EC] focus:border-[#FF4F17] focus:outline-none disabled:opacity-40"
        />
      ))}
    </div>
  );
};
