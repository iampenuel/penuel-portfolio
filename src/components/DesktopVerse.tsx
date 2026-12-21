/** @jsxRuntime classic */
// Use the existing React bundle so this lazy widget adds no runtime request on mobile.
import React, { useEffect, useState, type Ref } from 'react';
import { readingForDate } from '../data/grace.js';

type Props = {
  date: string;
  triggerRef: Ref<HTMLButtonElement>;
  onAttribution: () => void;
};

export default function DesktopVerse({ date, triggerRef, onAttribution }: Props) {
  const { reference, esvUrl } = readingForDate(date);
  const [result, setResult] = useState<{ date: string; text: string | null } | null>(null);
  const current = result?.date === date ? result : null;

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let text: string | null = null;
      try {
        const response = await fetch('/api/daily-verse', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)])
        });
        if (response.ok) {
          const data = await response.json();
          if (data.date === date && data.reference === reference && data.esvUrl === esvUrl &&
              typeof data.text === 'string' && data.text.trim()) text = data.text;
        }
      } catch {
        // The local schedule still supplies today's official passage link offline.
      }
      if (!controller.signal.aborted) setResult({ date, text });
    }
    void load();
    return () => controller.abort();
  }, [date, reference, esvUrl]);

  return (
    <aside className="verse-widget" aria-label="Verse of the day" aria-busy={!current}>
      <div className="verse-top">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
          <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75">
            <circle cx="12" cy="12" r="5.05" />
            <path d="M12 1.3V4 M12 20v2.7 M1.3 12H4 M20 12h2.7 M4.43 4.43l1.91 1.91 M17.66 17.66l1.91 1.91 M4.43 19.57l1.91-1.91 M17.66 6.34l1.91-1.91" />
          </g>
        </svg>
        <div>
          <span>VERSE OF THE DAY</span>
          <a href={esvUrl} target="_blank" rel="noopener noreferrer">
            {reference.replace('-', '–')} · ESV
          </a>
        </div>
      </div>
      <p>{current?.text ?? (current && (
        <a href={esvUrl} target="_blank" rel="noopener noreferrer">Read on ESV.org</a>
      ))}</p>
      <div className="verse-footer">
        <span>Curated daily rotation</span>
        <button
          ref={triggerRef}
          className="verse-attribution-trigger"
          type="button"
          aria-haspopup="dialog"
          aria-controls="esv-scripture-attribution"
          onClick={onAttribution}
        >
          ESV Scripture attribution
        </button>
      </div>
    </aside>
  );
}
