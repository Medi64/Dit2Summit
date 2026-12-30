// Berechnet Jodler und Riff nebenher, sonst würde das Startbild ruckeln (siehe compose() in szenen.js).
// Der Jodler ist viel schneller berechnet als das Riff, darum kommt er zuerst. So ist er auch auf langsamen Rechnern rechtzeitig da.
import { yodel } from './jodler.js';
import { band } from './riff.js';

const send = (sides) => postMessage(sides, sides.map((side) => side.buffer));
onmessage = ({ data: rate }) => { send([yodel(rate)]); send(band(rate)); };
