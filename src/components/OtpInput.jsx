import { useEffect, useRef } from 'react';

export default function OtpInput({
  digits,
  onChange,
  onComplete,
  disabled = false,
  state = 'default',
  focusSignal = 0,
}) {
  const inputRefs = useRef([]);

  useEffect(() => {
    const first = inputRefs.current[0];
    if (first && !disabled) {
      first.focus();
    }
  }, [focusSignal, disabled]);

  const focusBox = (idx) => {
    const el = inputRefs.current[idx];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const handleDigitChange = (idx, rawValue) => {
    const clean = rawValue.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[idx] = '';
      onChange(next);
      return;
    }

    // Handle multi-char input (e.g. mobile autofill)
    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6; i += 1) {
        next[i] = clean[i] || '';
      }
      onChange(next);
      const filledCount = Math.min(6, clean.length);
      focusBox(Math.min(5, filledCount - 1));
      if (next.every((d) => d !== '') && onComplete) {
        onComplete(next.join(''));
      }
      return;
    }

    const next = [...digits];
    next[idx] = clean;
    onChange(next);

    if (idx < 5) {
      focusBox(idx + 1);
    } else if (next.every((d) => d !== '') && onComplete) {
      onComplete(next.join(''));
    }
  };

  const handleKeyDown = (idx, event) => {
    if (event.key === 'Backspace') {
      if (digits[idx]) {
        const next = [...digits];
        next[idx] = '';
        onChange(next);
      } else if (idx > 0) {
        const next = [...digits];
        next[idx - 1] = '';
        onChange(next);
        focusBox(idx - 1);
      }
      event.preventDefault();
    } else if (event.key === 'ArrowLeft' && idx > 0) {
      event.preventDefault();
      focusBox(idx - 1);
    } else if (event.key === 'ArrowRight' && idx < 5) {
      event.preventDefault();
      focusBox(idx + 1);
    }
  };

  const handlePaste = (event) => {
    const pasted = (event.clipboardData?.getData('text') || '').replace(/\D/g, '');
    if (!pasted) return;
    event.preventDefault();
    const next = Array.from({ length: 6 }, (_, i) => pasted[i] || '');
    onChange(next);
    const lastIdx = Math.min(5, Math.max(0, pasted.length - 1));
    focusBox(lastIdx);
    if (next.every((d) => d !== '') && onComplete) {
      onComplete(next.join(''));
    }
  };

  return (
    <div className={`otp-grid is-${state}`} role="group" aria-label="6-digit verification code">
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${idx + 1} of 6`}
          className={`otp-box${digit ? ' has-value' : ''}`}
          onChange={(e) => handleDigitChange(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
        />
      ))}
    </div>
  );
}
