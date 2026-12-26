// The campus photo on the student sign-in page. Tap a badge to open the club.
import { useEffect, useState } from 'react';

const VISIBLE_CLUBS = 7;

// The whole logo inside the circle without its empty margins, on its own background colour.
const balloonImage = url => String(url).replace('/image/upload/', '/image/upload/e_trim:10/c_fit,w_142,h_142/c_pad,b_auto,w_200,h_200/f_auto,q_auto/');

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

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch('/api/clubs');
        const list = await response.json();
        if (!active || !response.ok || !Array.isArray(list)) return;
        const withLogo = list.filter(club => club.image && club.name);
        const open = withLogo.filter(club => club.status === 'open');
        // The clubs that are open now; any club while none is.
        setClubs(shuffled(open.length ? open : withLogo).slice(0, VISIBLE_CLUBS));
      } catch { /* The campus picture is enough. */ }
    })();
    return () => { active = false; };
  }, []);

  return (
    <div className="login-campus login-side">
      <p className="login-lawn login-line" aria-hidden="true">
        Find your people.<br />
        Find your place.
      </p>
      <div className="club-wall">
        {clubs.map(club => (
          <a key={club.id} className="club-balloon" href={'/?club=' + Number(club.id)} aria-label={club.name}>
            <span className="club-balloon-sway">
              <img src={balloonImage(club.image)} width="200" height="200" alt="" draggable="false" />
              <span className="club-balloon-tag">{club.name}</span>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
