// The sign-in page's picture: the campus with the clubs' logos as balloons. A tapped balloon flies away and the next club rises in its place.
import { useEffect, useState } from 'react';

// left and top in % of the picture, size against the others. A phone shows the first four.
const PLACES = [[53, 5, 1], [90, 7, .92], [64, 27, .84], [77, 9, 1.16], [87, 40, 1.04], [74, 45, .78], [95, 25, .74]];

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
        setShown(withLogo.slice(0, PLACES.length).map((club, index) => ({ index, leaving: false })));
        setNext(PLACES.length);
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
    <div className="login-campus" aria-hidden="true">
      <p className="login-lawn">Find your people.<br />Find your place.</p>
      {shown.map(({ index, leaving }, place) => {
        const [left, top, size] = PLACES[place], club = clubs[index];
        return (
          <span key={`${place}-${index}`} className={'club-balloon' + (leaving ? ' is-leaving' : '')} style={{ '--x': left, '--y': top, '--size': size, '--turn': place }}
            onClick={() => !leaving && letGo(place)}
            onAnimationEnd={event => { if (event.animationName === 'balloon-leave') swap(place); }}>
            <span className="club-balloon-sway">
              <img src={balloonImage(club.image)} width="200" height="200" alt="" draggable="false" />
              <span className="club-balloon-tag">{club.name}</span>
            </span>
          </span>
        );
      })}
    </div>
  );
}
