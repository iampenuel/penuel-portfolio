const dateFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const monthFormat = new Intl.DateTimeFormat('en-US', { month: 'long' });

export function desktopTime(now: Date, twentyFourHour: boolean) {
  const hour = now.getHours();
  const hours = twentyFourHour ? String(hour).padStart(2, '0') : String(hour % 12 || 12);
  const digits = hours + ':' + String(now.getMinutes()).padStart(2, '0');
  return {
    digits,
    menu: twentyFourHour ? digits : digits + (hour < 12 ? ' AM' : ' PM'),
    date: dateFormat.format(now).replace(',', '')
  };
}

export function calendarMonth(now: Date) {
  const year = now.getFullYear();
  const month = now.getMonth();
  const start = new Date(year, month, 1).getDay();
  const count = new Date(year, month + 1, 0).getDate();
  return {
    month: monthFormat.format(now),
    start,
    count,
    sixWeeks: start + count > 35,
    today: now.getDate()
  };
}
