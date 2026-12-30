// Nimmt eine Szene aus szenen.js in echter Zeit auf, als Bilder oder als Video mit Ton. Der Ton wird dabei nicht abgespielt.
//   node aufnahme.js bilder <szene> <ms,ms,…> <ordner>     node aufnahme.js video <szene> <datei.mp4>
// Umgebung: STIL, FARBEN, SPRACHE, BREITE, HOEHE, FEIN (Bildpunkte pro Punkt), RUHIG=1 (reduzierte Bewegung), DATEN (JSON für die Szene)
import { mkdir, writeFile } from 'node:fs/promises';
import { Browser } from './browser.js';

const [mode, name, a, b] = process.argv.slice(2);
const { STIL = 'topo', FARBEN = 'hell', SPRACHE = 'de', BREITE = 1280, HOEHE = 832, FEIN = 1, RUHIG, DATEN } = process.env;
const [width, height] = [Number(BREITE), Number(HOEHE)];
const data = { rate: 0.95, points: 1840, minutes: 31, ref: 'HB/ZH-015', ...JSON.parse(DATEN ?? '{}') };
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const SILENT = `localStorage.setItem('cw-trainer', ${JSON.stringify(JSON.stringify({ settings: { language: SPRACHE, style: STIL, theme: FARBEN }, profile: { name: 'Test', call: 'HB9ABC', goal: 'rufzeichen', from: 15, to: 18, keyTo: 18, minutes: 90 } }))});
window.fehler = []; addEventListener('error', (e) => fehler.push(e.message)); addEventListener('unhandledrejection', (e) => fehler.push(String(e.reason?.stack ?? e.reason)));
window.EchterTon = AudioContext;
window.AudioContext = class { sampleRate = 48000; state = 'running'; outputLatency = 0; get currentTime() { return performance.now() / 1000; } async resume() {}
  createGain() { return { gain: {}, connect: (x) => x, disconnect() {} }; }
  createBuffer(sides) { return { sides: Array(sides), copyToChannel(v, side) { this.sides[side] = v; } }; }
  createBufferSource() { return { connect: (x) => x, disconnect() {}, start(at = 0, late = 0) { window.ton.push({ at: Math.max(performance.now(), at * 1000), late, sides: this.buffer.sides }); }, stop() {} }; } };`;

const browser = await Browser.launch();
try {
  const { targetId } = await browser.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params) => browser.send(method, params, sessionId);
  const run = async (expression) => {
    const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: Number(FEIN), mobile: false });
  if (RUHIG) await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await send('Emulation.setScrollbarsHidden', { hidden: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: SILENT });
  await send('Page.navigate', { url: `http://127.0.0.1:${browser.port}/index.html` });
  await sleep(1200);
  await run(`document.querySelector('#logo .sign')?.click() ?? document.fonts.ready.then(() => { if (!document.querySelector('#app').firstChild) throw new Error('Die App startet nicht: ' + fehler.join()); })`);

  const frames = [];
  browser.socket.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.method !== 'Page.screencastFrame' || m.sessionId !== sessionId) return;
    frames.push([m.params.metadata.timestamp * 1000, m.params.data]);
    send('Page.screencastFrameAck', { sessionId: m.params.sessionId });
  });
  if (mode === 'video') await send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: width, maxHeight: height, everyNthFrame: 2 });
  await run(`Promise.all([import('/js/szenen.js'), import('/js/texte.js'), import('/js/audio.js')]).then(([{ playScene }, { T }, { Player }]) => {
    window.ton = []; window.ende = 0; window.beginn = performance.now();
    playScene('${name}', { T, player: new Player(), data: ${JSON.stringify(data)} }, () => { ende = performance.now(); });
  })`);
  const from = Date.now();
  if (mode === 'bilder') {
    await mkdir(b, { recursive: true });
    for (const ms of a.split(',').map(Number)) {
      await sleep(ms - (Date.now() - from));
      const { data: png } = await send('Page.captureScreenshot', { format: 'png' });
      await writeFile(`${b}/${name}-${ms}.png`, Buffer.from(png, 'base64'));
    }
  } else {
    while (!(await run('ende'))) await sleep(200);
    await send('Page.stopScreencast');
    const [origin, start, end, sound] = JSON.parse(await run('JSON.stringify([performance.timeOrigin, beginn, ende, ton[0]?.at ?? beginn])'));
    console.log(`${name}: ${Math.round(end - start)} ms, Ton ab ${Math.round(sound - start)} ms, ${frames.length} Bilder`);
    const used = frames.map(([t, jpeg]) => [t - origin - start, jpeg]).filter(([t]) => t > -40 && t < end - start);
    await run('window.bilder = []');
    for (let i = 0; i < used.length; i += 40) await run(`bilder.push(...${JSON.stringify(used.slice(i, i + 40))}); 1`);
    const mp4 = await run(`(async () => {
      const images = [];
      for (const [t, jpeg] of bilder) images.push([t, await createImageBitmap(new Blob([Uint8Array.from(atob(jpeg), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }))]);
      const canvas = document.createElement('canvas'); canvas.width = ${width}; canvas.height = ${height};
      const pen = canvas.getContext('2d'); const draw = (k) => pen.drawImage(images[k][1], 0, 0, canvas.width, canvas.height); draw(0);
      const ctx = new EchterTon(); await ctx.resume();
      const target = ctx.createMediaStreamDestination();
      const stream = canvas.captureStream(30); stream.addTrack(target.stream.getAudioTracks()[0]);
      const recorder = new MediaRecorder(stream, { mimeType: 'video/mp4;codecs=avc1.42E028,mp4a.40.2', videoBitsPerSecond: 6e6, audioBitsPerSecond: 192000 });
      const parts = []; recorder.ondataavailable = (e) => parts.push(e.data); recorder.start();
      const from = performance.now();
      for (const { at, late, sides } of ton) {
        const source = ctx.createBufferSource(); source.buffer = ctx.createBuffer(sides.length, sides[0].length, 48000);
        sides.forEach((v, k) => source.buffer.copyToChannel(v, k)); source.connect(target); source.start(ctx.currentTime + (at - beginn) / 1000, late);
      }
      let k = 0;
      await new Promise((done) => { const id = setInterval(() => { const t = performance.now() - from; while (k + 1 < images.length && images[k + 1][0] <= t) k++; draw(k); if (t > ende - beginn) { clearInterval(id); done(); } }, 16); });
      await new Promise((done) => { recorder.onstop = done; recorder.stop(); });
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
      let text = ''; for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
      return btoa(text);
    })()`);
    await writeFile(a, Buffer.from(mp4, 'base64'));
  }
  const errors = await run('fehler');
  if (errors.length) console.log('Fehler:', errors);
} finally { await browser.close(); }
