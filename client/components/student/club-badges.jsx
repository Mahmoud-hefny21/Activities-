// The campus photo on the student sign-in page. Tap a badge to open the club.
import { useEffect, useState } from 'react';

// The whole logo inside the circle, on its own background colour.
const badgeImage = url => String(url).replace('/image/upload/', '/image/upload/c_fit,w_160,h_160/c_pad,b_auto,w_200,h_200/f_auto,q_auto/');
const trimmedImage = url => String(url).replace('/image/upload/', '/image/upload/e_trim:10/c_fit,w_200,h_200/f_auto,q_auto/');

// A logo that is a circle itself: without its margins it is square, its corners are empty and its edge is not.
function isRound(img) {
  const size = 60;
  if (Math.abs(img.naturalWidth / img.naturalHeight - 1) > 0.06) return false;
  const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.fillStyle = '#fff';
  context.fillRect(0, 0, size, size);
  context.drawImage(img, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size);
  const at = (x, y) => data.subarray((Math.floor(y) * size + Math.floor(x)) * 4, (Math.floor(y) * size + Math.floor(x)) * 4 + 3);
  const corner = at(2, 2),
    empty = point => point.every((value, index) => Math.abs(value - corner[index]) < 40);
  if (![at(57, 2), at(2, 57), at(57, 57)].every(empty)) return false;
  const edge = Array.from({ length: 48 }, (_, index) => (index * Math.PI) / 24);
  return edge.filter(angle => ![0.9, 0.94].some(r => !empty(at(30 + 30 * r * Math.cos(angle), 30 + 30 * r * Math.sin(angle))))).length <= 5;
}

// A round logo fills its badge; any other stands whole inside it.
function Badge({ url }) {
  const [round, setRound] = useState(false);
  useEffect(() => {
    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      try {
        setRound(isRound(probe));
      } catch {
        /* The whole logo stays. */
      }
    };
    probe.src = trimmedImage(url);
    return () => {
      probe.onload = null;
    };
  }, [url]);
  return <img src={round ? trimmedImage(url) : badgeImage(url)} width="200" height="200" alt="" draggable="false" />;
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
        // Home page order, where a club that opens goes first. Any club while none is open.
        setClubs((open.length ? open : withLogo).slice(0, 4));
      } catch {
        /* The campus picture is enough. */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="login-campus login-side">
      <div className="login-welcome">
        <p className="login-lawn login-line" aria-hidden="true">
          Find your people.
          <br />
          Find your place.
        </p>
        <div className="club-wall">
          {clubs.map(club => (
            <a key={club.id} className="club-balloon" href={'/?club=' + Number(club.id)} aria-label={club.name}>
              <span className="club-balloon-sway">
                <Badge url={club.image} />
                <span className="club-balloon-tag">{club.name}</span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </div>
  );
}
