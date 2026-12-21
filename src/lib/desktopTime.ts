const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

export function desktopTime(now: Date, twentyFourHour: boolean) {
  const hour = now.getHours();
  const hours = twentyFourHour ? String(hour).padStart(2, '0') : String(hour % 12 || 12);
  const digits = hours + ':' + String(now.getMinutes()).padStart(2, '0');
  return {
    menu: twentyFourHour ? digits : digits + (hour < 12 ? ' AM' : ' PM'),
    date: dateFormat.format(now).replace(',', '')
  };
}

export function nextLocalMidnight(now: Date) {
  // Construct the next civil date, since a local day can span 23 or 25 hours.
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
}

/** The local menu and UTC reading share one tick. Every UTC midnight is a minute boundary. */
export function watchDesktopClock(update: (now: Date) => void) {
  let timer: number | undefined;
  const sync = () => {
    window.clearTimeout(timer);
    if (document.hidden) return;

    const now = new Date();
    update(now);
    const untilMinute = 60_000 - now.getTime() % 60_000;
    timer = window.setTimeout(sync, untilMinute);
  };

  sync();
  window.addEventListener('focus', sync);
  window.addEventListener('pageshow', sync);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('resume', sync);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('focus', sync);
    window.removeEventListener('pageshow', sync);
    document.removeEventListener('visibilitychange', sync);
    document.removeEventListener('resume', sync);
  };
}
