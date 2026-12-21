// A print's key determines its artwork, regardless of which photo is in front.
export const prints = [
  {
    key: 'caritas', word: 'Caritas', src: '/assets/photos/event-portrait.webp', position: '49% 44%',
    description: 'Penuel in a black cap and glasses, wearing a bright green lanyard.'
  },
  {
    key: 'christi', word: 'Christi', src: '/assets/photos/icds-symposium-2026.webp', position: '80% 50%',
    description: 'Penuel beside his neonatal brain MRI research poster at Penn State’s 2026 ICDS Symposium.'
  },
  {
    key: 'urget', word: 'urget', src: '/assets/photos/formal-event.jpg', position: '52% 36%',
    description: 'Penuel in a tie and dark sweater at an evening event.'
  },
  {
    key: 'nos', word: 'nos.', src: '/assets/photos/event-fun.webp', position: '50% 12%',
    description: 'Penuel laughing in a black cap and green lanyard at an event.'
  }
] as const;

export const initialStack = { index: 0, back: false };

export function updateStack(state: typeof initialStack, action: 1 | -1 | 'turn' | 'activate' | 'return') {
  if (action === 'turn') return { ...state, back: !state.back };
  if (action === 'return' || (action === 'activate' && state.back)) return { ...state, back: false };
  const delta = action === 'activate' ? 1 : action;
  return { index: (state.index + delta + prints.length) % prints.length, back: false };
}
