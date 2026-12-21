import { useState } from 'react';
import { portfolioAppById } from '../data/portfolioApps';
import { calendarMonth, type desktopTime } from '../lib/desktopTime';
import { disconnectedListening, listeningView, type ListeningSnapshot } from '../lib/nowPlaying';

type WidgetsProps = {
  now: Date;
  clock: ReturnType<typeof desktopTime>;
  twentyFourHour: boolean;
  toggleTime: () => void;
  listening?: ListeningSnapshot;
};

function MusicWidget({ snapshot, now }: { snapshot: ListeningSnapshot; now: Date }) {
  const track = listeningView(snapshot, now);
  const [failedArtwork, setFailedArtwork] = useState<string | null>(null);
  const content = (
    <>
      <span className="listening-cover" aria-hidden="true">
        {track.artwork && track.artwork !== failedArtwork ? (
          <img src={track.artwork} alt="" referrerPolicy="no-referrer" onError={() => setFailedArtwork(track.artwork)} />
        ) : (
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {snapshot.data?.status === 'private' && !snapshot.isSample ? (
              <><rect x="5" y="10" width="14" height="12" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2" /></>
            ) : (
              <><path d="M9 17V5l12-2v12M9 9l12-2" /><ellipse cx="6" cy="18" rx="3" ry="2.5" /><ellipse cx="18" cy="16" rx="3" ry="2.5" /></>
            )}
          </svg>
        )}
      </span>
      <span className="listening-details">
        <span className="listening-status">
          {track.playing && <span aria-hidden="true" className="listening-meter"><i /><i /><i /><i /></span>}
          {track.label}
        </span>
        <strong title={track.title}>{track.title}</strong>
        <span className="listening-artist" title={track.artist}>{track.artist}</span>
      </span>
    </>
  );
  return track.url ? (
    <a className="desktop-widget listening-widget" href={track.url} target="_blank" rel="noopener noreferrer">
      {content}<span className="sr-only">Opens in a new tab</span>
    </a>
  ) : (
    <div className="desktop-widget listening-widget">{content}</div>
  );
}

export function DesktopWidgets({ now, clock, twentyFourHour, toggleTime, listening = disconnectedListening }: WidgetsProps) {
  const calendar = calendarMonth(now);
  return (
    <section className="desktop-widgets" aria-label="Desktop widgets">
      <a className="desktop-widget portrait-widget" href={portfolioAppById.github.externalUrl} target="_blank"
        rel="noopener noreferrer" aria-label="Penuel on GitHub, opens in a new tab">
        <img src="/assets/github-profile.png" draggable={false} alt="" />
      </a>
      <a className="desktop-widget linkedin-widget" href={portfolioAppById.linkedin.externalUrl} target="_blank"
        rel="noopener noreferrer" aria-label="Penuel on LinkedIn, opens in a new tab">
        <svg aria-hidden="true" viewBox="0 0 76 76" fill="currentColor">
          <path d="M3 27H18V73H3ZM10.5 3A8.6 8.6 0 1 0 10.5 20.2A8.6 8.6 0 1 0 10.5 3ZM27 27H41.4V33.3C44.5 28 49.8 25.8 56.4 25.8C69.4 25.8 73 34.2 73 46V73H57.7V48C57.7 41.4 56 38.4 50.5 38.4C44.6 38.4 42 42.3 42 48.9V73H27Z" />
        </svg>
      </a>
      <button className="desktop-widget clock-widget" type="button" onClick={toggleTime}
        title="Switch between 12 and 24 hours"
        aria-label={`${clock.date} ${now.getFullYear()}, ${clock.menu}. Switch to ${twentyFourHour ? 12 : 24}-hour clock`}>
        <span className="clock-digits">{clock.digits}</span>
        <span className="clock-calendar" aria-hidden="true">
          <strong>{calendar.month}</strong>
          <span className="calendar-days" data-six-weeks={calendar.sixWeeks}>
            {Array.from('SMTWTFS', (day, i) => <span className="calendar-weekday" key={i}>{day}</span>)}
            {Array.from({ length: calendar.count }, (_, i) => (
              <span key={i + 1} style={i === 0 ? { gridColumnStart: calendar.start + 1 } : undefined}
                className={i + 1 === calendar.today ? 'today' : undefined}>{i + 1}</span>
            ))}
          </span>
        </span>
      </button>
      <MusicWidget snapshot={listening} now={now} />
    </section>
  );
}
