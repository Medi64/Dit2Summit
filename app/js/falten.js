const WIDEST = 1600; // Bildpunkte, breiter wird kein Bild. Beim Auffalten fällt das nicht auf.
const PAD = 10; // Platz für die halbe Strichbreite

/**
 * Zeigt das Auffalten des Bergs im Startlogo mit einem fertigen Bild je Höhenlinie, die Grafikkarte verschiebt sie nur noch.
 * Über das SVG gibt es unter Linux keinen guten Weg: Bewegt die Grafikkarte die Höhenlinien, reicht auf einem 4K-Bildschirm
 * ihr Speicher nicht und das Bild flackert. Zeichnet der Prozessor den Berg in jedem Bild neu, stockt es.
 * Am Schluss übernimmt das gestochen scharfe SVG. Farben und Formen kommen aus dem SVG und aus style.css, Lage und Verlauf sind dieselben wie dort.
 */
export function foldWithImages(stage) {
  const map = stage.querySelector('.karte');
  const svg = map.ownerSVGElement;
  const { a: size, e: left, f: top } = svg.getScreenCTM();
  const [from, to] = [-left / size, (stage.clientWidth - left) / size]; // sichtbarer Bereich
  const sharp = Math.min(1, WIDEST / stage.clientWidth) * size;
  const box = document.createElement('div');
  box.className = 'falten';

  const moves = [...map.querySelectorAll('.r')].map((line) => {
    const b = line.getBBox();
    const x = Math.max(from, b.x - PAD);
    const y = b.y - PAD;
    const width = Math.max(1, Math.min(to, b.x + b.width + PAD) - x);
    const height = b.height + 2 * PAD;
    const image = box.appendChild(document.createElement('canvas'));
    image.width = Math.ceil(width * sharp);
    image.height = Math.ceil(height * sharp);
    image.style.width = `${image.width / sharp * size}px`;
    image.style.height = `${image.height / sharp * size}px`;
    const c = image.getContext('2d');
    for (const use of line.querySelectorAll('use')) {
      const { fill, fillOpacity, stroke, strokeWidth } = getComputedStyle(use);
      const path = new Path2D(svg.querySelector(use.getAttribute('href')).getAttribute('d'));
      c.setTransform(sharp, 0, 0, sharp, (Number(use.getAttribute('x')) - x) * sharp, (Number(use.getAttribute('y')) - y) * sharp);
      c.globalAlpha = Number(fillOpacity);
      c.fillStyle = fill;
      c.fill(path, 'evenodd');
      if (stroke === 'none') continue;
      c.globalAlpha = 1;
      c.strokeStyle = stroke;
      c.lineWidth = parseFloat(strokeWidth);
      c.stroke(path);
    }
    const place = (move, high) => ({ transform: `translate(${left + size * x}px, ${top + size * (move + high * y)}px) scale(1, ${high})` });
    // Dieselben Werte wie bei .lg .r und a6 in style.css
    return [image, [place(-364, 1), place(parseFloat(line.style.getPropertyValue('--y')), 0.5)]];
  });

  map.style.visibility = 'hidden';
  svg.before(box);
  const runs = moves.map(([image, frames]) => image.animate(frames, { delay: 700, duration: 1700, easing: 'cubic-bezier(.3,0,.15,1)', fill: 'both' }));
  Promise.all(runs.map((r) => r.finished)).then(() => { map.style.visibility = ''; box.remove(); }, () => {});
}
