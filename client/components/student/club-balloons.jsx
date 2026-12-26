// The campus poster on the student sign-in page. Tap a badge to see another club.
import { useEffect, useState } from 'react';

const VISIBLE_CLUBS = 7;

// The whole logo inside the circle, on its own background colour.
const balloonImage = url => String(url).replace('/image/upload/', '/image/upload/c_fit,w_160,h_160/c_pad,b_auto,w_200,h_200/f_auto,q_auto/');
const stillPicture = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

function shuffled(list) {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i -= 1) {
    const other = Math.floor(Math.random() * (i + 1));
    [mixed[i], mixed[other]] = [mixed[other], mixed[i]];
  }
  return mixed;
}

export function ClubBalloons() {
  const [clubs, setClubs] = useState([]);
  const [shown, setShown] = useState([]); // for each place: which club, and whether it is flying away
  const [next, setNext] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch('/api/clubs');
        const list = await response.json();
        if (!active || !response.ok || !Array.isArray(list)) return;
        const withLogo = shuffled(list.filter(club => club.image && club.name));
        setClubs(withLogo);
        setShown(withLogo.slice(0, VISIBLE_CLUBS).map((club, index) => ({ index, leaving: false })));
        setNext(VISIBLE_CLUBS);
      } catch { /* The campus picture is enough. */ }
    })();
    return () => { active = false; };
  }, []);

  const put = (place, value) => setShown(all => all.map((item, index) => (index === place ? value : item)));
  function swap(place) {
    const used = new Set(shown.map(item => item.index));
    let index = next % clubs.length;
    for (let tries = 0; tries < clubs.length && used.has(index); tries += 1) index = (index + 1) % clubs.length;
    put(place, { index, leaving: false });
    setNext(index + 1);
  }
  const letGo = place => (stillPicture() ? swap(place) : put(place, { ...shown[place], leaving: true }));

  return (
    <div className="login-campus login-side">
      <p className="login-lawn login-line" aria-hidden="true">
        Find your people.<br />
        <em>Find your place.
          <svg viewBox="0 0 200 15" fill="currentColor">
            <path d="M2 11Q87 -6 198 7Q202 8 195 9Q99 3 8 15Q0 16 2 11Z" />
          </svg>
        </em>
      </p>
      <div className="club-wall">
        {shown.map(({ index, leaving }, place) => {
          const club = clubs[index];
          return (
            <button key={place} type="button" className={'club-balloon' + (leaving ? ' is-leaving' : '')}
              aria-label={clubs.length > VISIBLE_CLUBS ? `${club.name} — show another club` : club.name}
              disabled={clubs.length <= VISIBLE_CLUBS}
              onClick={() => !leaving && letGo(place)}
              onAnimationEnd={event => { if (event.animationName === 'balloon-leave') swap(place); }}>
              <span className="club-balloon-sway">
                <img src={balloonImage(club.image)} width="200" height="200" alt="" draggable="false" />
                <span className="club-balloon-tag">{club.name}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
