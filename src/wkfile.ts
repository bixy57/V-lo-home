// Séances perso : éditeur par blocs, import .zwo / .erg / .mrc, export .zwo.
import type { Step, Workout } from './workout';

/** Bloc de l'éditeur : palier, rampe ou intervalles répétés. */
export type Block =
  | { kind: 'steady'; label: string; durationS: number; pct: number }
  | { kind: 'ramp'; label: string; durationS: number; from: number; to: number }
  | { kind: 'reps'; label: string; reps: number; onS: number; onPct: number; offS: number; offPct: number };

export interface CustomWorkout extends Workout {
  blocks: Block[];
  custom: true;
}

export function zoneLabel(pct: number) {
  return pct < 56 ? 'Récup' : pct < 76 ? 'Endurance' : pct < 91 ? 'Tempo' : pct < 106 ? 'Seuil' : pct < 121 ? 'VO2max' : 'Anaérobie';
}

export function blocksToSteps(blocks: Block[]): Step[] {
  const out: Step[] = [];
  for (const b of blocks) {
    if (b.kind === 'steady') out.push({ label: b.label || zoneLabel(b.pct), durationS: b.durationS, from: b.pct, to: b.pct });
    else if (b.kind === 'ramp') out.push({ label: b.label || (b.to >= b.from ? 'Rampe' : 'Retour au calme'), durationS: b.durationS, from: b.from, to: b.to });
    else
      for (let i = 0; i < b.reps; i++) {
        out.push({ label: b.label || zoneLabel(b.onPct), durationS: b.onS, from: b.onPct, to: b.onPct });
        if (b.offS > 0) out.push({ label: 'Récup', durationS: b.offS, from: b.offPct, to: b.offPct });
      }
  }
  return out.filter((s) => s.durationS > 0);
}

/** Regroupe des paliers en blocs (rampes et paliers ; les répétitions on/off sont reconnues). */
export function stepsToBlocks(steps: Step[]): Block[] {
  const blocks: Block[] = [];
  let i = 0;
  while (i < steps.length) {
    const a = steps[i], b = steps[i + 1];
    const flat = (s?: Step) => s && s.from === s.to;
    if (flat(a) && flat(b)) {
      let n = 1;
      while (
        steps[i + 2 * n] && steps[i + 2 * n + 1] &&
        same(steps[i + 2 * n], a) && same(steps[i + 2 * n + 1], b)
      ) n++;
      if (n >= 2) {
        blocks.push({ kind: 'reps', label: a.label, reps: n, onS: a.durationS, onPct: a.from, offS: b.durationS, offPct: b.from });
        i += 2 * n;
        continue;
      }
    }
    blocks.push(a.from === a.to
      ? { kind: 'steady', label: a.label, durationS: a.durationS, pct: a.from }
      : { kind: 'ramp', label: a.label, durationS: a.durationS, from: a.from, to: a.to });
    i++;
  }
  return blocks;
}
const same = (x: Step, y: Step) => x.durationS === y.durationS && x.from === y.from && x.to === y.to;

const KEY = 'customWorkouts';
export function loadCustom(): CustomWorkout[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; }
}
export function saveCustom(list: CustomWorkout[]) {
  localStorage.setItem(KEY, JSON.stringify(list));
}
export function makeCustom(name: string, blocks: Block[], id = `my-${Date.now().toString(36)}`): CustomWorkout {
  return { id, name: name.trim() || 'Ma séance', blocks, steps: blocksToSteps(blocks), custom: true };
}

// ---------- Import ----------
const num = (v: string | undefined, d = 0) => (v === undefined || v === '' || isNaN(Number(v)) ? d : Number(v));
const unescape = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Fichier .zwo (XML) : Warmup, Cooldown, Ramp, SteadyState, IntervalsT, FreeRide, MaxEffort. */
export function parseZwo(text: string, fallbackName = 'Séance importée'): CustomWorkout {
  const name = unescape(/<name>([\s\S]*?)<\/name>/i.exec(text)?.[1]?.trim() || fallbackName);
  const body = /<workout>([\s\S]*?)<\/workout>/i.exec(text)?.[1];
  if (!body) throw new Error('balise <workout> introuvable');
  const blocks: Block[] = [];
  const re = /<(\w+)\b([^>]*?)\/?>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) {
    const tag = m[1].toLowerCase();
    const at: Record<string, string> = {};
    for (const a of m[2].matchAll(/(\w+)\s*=\s*"([^"]*)"/g)) at[a[1].toLowerCase()] = a[2];
    const p = (k: string, d = 0) => Math.round(num(at[k], d) * 100);
    const dur = Math.round(num(at.duration));
    switch (tag) {
      case 'warmup': blocks.push({ kind: 'ramp', label: 'Échauffement', durationS: dur, from: p('powerlow', 0.5), to: p('powerhigh', 0.75) }); break;
      case 'cooldown': blocks.push({ kind: 'ramp', label: 'Retour au calme', durationS: dur, from: p('powerlow', 0.6), to: p('powerhigh', 0.4) }); break;
      case 'ramp': blocks.push({ kind: 'ramp', label: '', durationS: dur, from: p('powerlow'), to: p('powerhigh') }); break;
      case 'steadystate': {
        const pct = at.power !== undefined ? p('power') : Math.round((p('powerlow') + p('powerhigh')) / 2);
        blocks.push({ kind: 'steady', label: '', durationS: dur, pct });
        break;
      }
      case 'intervalst': {
        const on = at.onpower !== undefined ? p('onpower') : Math.round((p('poweronlow') + p('poweronhigh')) / 2);
        const off = at.offpower !== undefined ? p('offpower') : Math.round((p('powerofflow') + p('poweroffhigh')) / 2);
        blocks.push({ kind: 'reps', label: '', reps: Math.max(1, Math.round(num(at.repeat, 1))), onS: Math.round(num(at.onduration)), onPct: on, offS: Math.round(num(at.offduration)), offPct: off });
        break;
      }
      case 'freeride': blocks.push({ kind: 'steady', label: 'Libre', durationS: dur, pct: 55 }); break;
      case 'maxeffort': blocks.push({ kind: 'steady', label: 'Effort max', durationS: dur, pct: 150 }); break;
    }
  }
  const ok = blocks.filter((b) => (b.kind === 'reps' ? b.onS > 0 : b.durationS > 0));
  if (!ok.length) throw new Error('aucun bloc reconnu');
  return makeCustom(name, ok);
}

/** Fichiers .erg (watts) et .mrc (% FTP) : points « minutes valeur » reliés entre eux. */
export function parseErgMrc(text: string, ftp: number, fallbackName = 'Séance importée'): CustomWorkout {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  let name = fallbackName, fileFtp = 0, watts = false, inData = false;
  const pts: [number, number][] = [];
  for (const l of lines) {
    if (/^\[course data\]/i.test(l)) { inData = true; continue; }
    if (/^\[end course data\]/i.test(l)) { inData = false; continue; }
    if (!inData) {
      let m;
      if ((m = /^(?:file name|description)\s*=\s*(.+)$/i.exec(l)) && name === fallbackName) name = m[1].replace(/\.(erg|mrc)$/i, '').trim();
      if ((m = /^ftp\s*=\s*(\d+)/i.exec(l))) fileFtp = Number(m[1]);
      if (/minutes\s+watts/i.test(l)) watts = true;
      if (/minutes\s+percent/i.test(l)) watts = false;
      continue;
    }
    const m = /^(-?[\d.]+)\s+(-?[\d.]+)/.exec(l);
    if (m) pts.push([Number(m[1]), Number(m[2])]);
  }
  if (pts.length < 2) throw new Error('pas de données [COURSE DATA]');
  const ref = fileFtp || ftp;
  const toPct = (v: number) => Math.round(watts ? (v / ref) * 100 : v);
  const steps: Step[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const dS = Math.round((pts[i + 1][0] - pts[i][0]) * 60);
    if (dS <= 0) continue;
    const from = toPct(pts[i][1]), to = toPct(pts[i + 1][1]);
    const label = from === to ? zoneLabel(from) : i === 0 ? 'Échauffement' : to < from ? 'Retour au calme' : 'Rampe';
    steps.push({ label, durationS: dS, from, to });
  }
  if (!steps.length) throw new Error('aucun bloc reconnu');
  return makeCustom(name, stepsToBlocks(steps));
}

export function importWorkoutFile(fileName: string, text: string, ftp: number): CustomWorkout {
  const base = fileName.replace(/\.[^.]+$/, '');
  if (/\.zwo$/i.test(fileName) || /<workout_file/i.test(text)) return parseZwo(text, base);
  if (/\.(erg|mrc)$/i.test(fileName) || /\[course data\]/i.test(text)) return parseErgMrc(text, ftp, base);
  throw new Error('format non reconnu (.zwo, .erg ou .mrc attendu)');
}

// ---------- Export .zwo ----------
export function toZwo(w: Workout & { blocks?: Block[] }): string {
  const blocks = w.blocks ?? stepsToBlocks(w.steps);
  const f = (p: number) => (p / 100).toFixed(2);
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rows = blocks.map((b) =>
    b.kind === 'steady' ? `    <SteadyState Duration="${b.durationS}" Power="${f(b.pct)}"/>`
    : b.kind === 'ramp' ? `    <Ramp Duration="${b.durationS}" PowerLow="${f(b.from)}" PowerHigh="${f(b.to)}"/>`
    : `    <IntervalsT Repeat="${b.reps}" OnDuration="${b.onS}" OffDuration="${b.offS}" OnPower="${f(b.onPct)}" OffPower="${f(b.offPct)}"/>`);
  return `<workout_file>\n  <author>Vélo Maison</author>\n  <name>${esc(w.name)}</name>\n  <sportType>bike</sportType>\n  <workout>\n${rows.join('\n')}\n  </workout>\n</workout_file>\n`;
}
