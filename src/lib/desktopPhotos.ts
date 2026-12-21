const aboutPhotos = [
  { src: '/assets/photos/event-portrait.webp', position: '49% 44%', description: 'Penuel in a black cap and glasses, wearing a bright green lanyard.' },
  { src: '/assets/photos/icds-symposium-2026.webp', position: '80% 24%', description: 'Penuel beside his neonatal brain MRI research poster at Penn State’s 2026 ICDS Symposium.' },
  { src: '/assets/photos/formal-event.jpg', position: '52% 36%', description: 'Penuel in a tie and dark sweater at an evening event.' },
  { src: '/assets/photos/event-fun.webp', position: '50% 12%', description: 'Penuel laughing in a black cap and green lanyard at an event.' }
];

export const initialStack = { photos: aboutPhotos, index: 0 };

export function updateStack(state: typeof initialStack, action: 1 | -1 | { failed: string }) {
  const { photos, index } = state;
  if (!photos.length) return state;
  if (typeof action === 'number') {
    return { photos, index: (index + action + photos.length) % photos.length };
  }

  // A failed back card must not change the front photo. A failed front reveals the next.
  const remaining = photos.filter(photo => photo.src !== action.failed);
  const current = remaining.indexOf(photos[index]);
  const next = index < remaining.length ? index : 0;
  return { photos: remaining, index: current >= 0 ? current : next };
}
