// Tutorial animato "Come posizionare gli adesivi": copione + disegno deterministico per tempo t.
// Usato per generare il video MP4 (tools/render-tutorial.html) e per sincronizzare la voce nell'app.

const C = {
  bg: '#0b0d12', panel: '#12151c', line: '#2f3646', text: '#e8ebf1', muted: '#9aa2b1',
  accent: '#3dd6c4', accent2: '#ff7a59', sticker: '#5cff3a', bad: '#f87171', ok: '#4ade80',
  frame: '#5b6476', wheel: '#2a303c', skin: '#d9a77c', skinFar: '#8a6c55', jersey: '#2456b5', jerseyFar: '#1a3466',
  shorts: '#15171c', shortsFar: '#2a2e36', shoe: '#e8ebf1', shoeFar: '#9aa2b1', bone: '#f1efe6',
};

// ------------------------------------------------------------------ copione
const SIDE_POINTS = [
  { key: 'acromion', title: 'Spalla', tech: 'acromion', where: 'La punta ossea in cima alla spalla', caption: 'Spalla: cerca con le dita la punta ossea in cima alla spalla e metti lì l\'adesivo.' },
  { key: 'elbow', title: 'Gomito', tech: 'epicondilo laterale', where: 'L\'osso che sporge all\'esterno del gomito', caption: 'Gomito: piega un po\' il braccio e senti l\'osso che sporge sul lato esterno del gomito.' },
  { key: 'wrist', title: 'Polso', tech: 'stiloide dell\'ulna', where: 'L\'ossicino dal lato del mignolo', caption: 'Polso: l\'ossicino che sporge dal lato del mignolo. Se usi i guanti, mettilo sul guanto.' },
  { key: 'troch', title: 'Anca', tech: 'grande trocantere', where: 'L\'osso sul fianco che si muove ruotando la gamba', caption: 'Anca: appoggia le dita sul fianco e ruota la gamba in dentro e in fuori. L\'osso che senti muoversi è il punto giusto.' },
  { key: 'knee', title: 'Ginocchio', tech: 'epicondilo laterale del femore', where: 'L\'osso esterno, appena sopra la piega', caption: 'Ginocchio: con il pedale in avanti, cerca l\'osso sul lato esterno, appena sopra la piega del ginocchio.' },
  { key: 'ankle', title: 'Caviglia', tech: 'malleolo laterale', where: 'L\'osso tondo all\'esterno della caviglia', caption: 'Caviglia: l\'osso tondo che sporge all\'esterno. Va bene anche sopra il calzino.' },
  { key: 'crank', title: 'Pedivella', tech: 'faccia esterna della pedivella', where: 'Fuori dalla pedivella, 3–5 cm prima del pedale', caption: 'Pedivella: l\'ultimo adesivo va sulla bici. Mettilo fuori dalla pedivella, al centro, tre o quattro dita prima del pedale. Non sopra il pedale: lì lo coprono pedale e scarpa.' },
];
const FRONT_POINTS = [
  { key: 'asis', title: 'Bacino', tech: 'spina iliaca anteriore', where: 'Le due punte ossee davanti, ai lati della pancia', caption: 'Ora la vista da davanti. Bacino: le due punte ossee davanti, ai lati della pancia, all\'altezza della cintura. Un adesivo per lato.' },
  { key: 'patella', title: 'Ginocchia', tech: 'centro della rotula', where: 'Al centro della rotula, su tutte e due', caption: 'Ginocchia: al centro della rotula, su tutte e due le gambe.' },
  { key: 'ankleF', title: 'Caviglie', tech: 'centro anteriore della caviglia', where: 'Davanti, dove la gamba incontra il piede', caption: 'Caviglie: davanti, al centro, dove la gamba incontra il piede.' },
];

export const SCENES = [
  { kind: 'title', title: 'Come posizionare gli adesivi', caption: 'In questo video vedi dove mettere gli adesivi per misurare la tua posizione in bici con più precisione.' },
  { kind: 'materials', title: 'Cosa ti serve', caption: 'Ti servono 20 adesivi rotondi, grandi più o meno come una moneta, di un colore fluo che si vede bene sui vestiti e sul muro: 7 per lato e 6 davanti.' },
  { kind: 'rules', title: 'Prima di iniziare', caption: 'Mettili mentre sei seduto in sella, con il pedale tutto in avanti. Attaccali sulla pelle o su vestiti aderenti e premili bene. Meglio farsi aiutare.' },
  ...SIDE_POINTS.map((p, i) => ({ kind: 'side', point: p.key, step: i + 1, steps: SIDE_POINTS.length, title: p.title, tech: p.tech, where: p.where, caption: p.caption })),
  { kind: 'mirror', title: 'Ripeti dall\'altro lato', caption: 'Ora metti gli stessi sette adesivi anche sull\'altro lato del corpo.' },
  ...FRONT_POINTS.map((p, i) => ({ kind: 'front', point: p.key, step: i + 1, steps: FRONT_POINTS.length, title: p.title, tech: p.tech, where: p.where, caption: p.caption })),
  { kind: 'mistakes', title: 'Errori da evitare', caption: 'Attenzione a tre errori: vestiti larghi che si muovono, adesivi dello stesso colore della maglia, adesivi coperti dal braccio o dal manubrio.' },
  { kind: 'app', title: 'Controlla nell\'app', caption: 'Nell\'app tocca Tara colore e poi un adesivo. Durante la ripresa controlla che l\'app li veda tutti.' },
  { kind: 'end', title: 'Pronto per le riprese', caption: 'Fatto! Ora puoi fare le tre riprese guidate.' },
];
// durata di ogni scena dal testo (≈ 13 caratteri al secondo + pausa)
let acc = 0;
for (const s of SCENES) {
  s.dur = Math.max(s.kind === 'title' || s.kind === 'end' ? 4.5 : 5.5, s.caption.length / 14 + 1.4);
  s.start = acc; acc += s.dur;
}
export const TOTAL = acc;

export function sceneAt(t) {
  const i = Math.max(0, SCENES.findIndex((s) => t >= s.start && t < s.start + s.dur));
  const s = SCENES[i];
  return { i, s, local: t - s.start, p: Math.min(1, (t - s.start) / s.dur) };
}

// ------------------------------------------------------------------ geometria
const ease = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const seg = (x, a, b) => ease((x - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const P = (x, y) => ({ x, y });
function ik(H, A, T, S, dir = 1) {
  const dx = A.x - H.x, dy = A.y - H.y, d = Math.hypot(dx, dy);
  const a = (T * T - S * S + d * d) / (2 * d), h = Math.sqrt(Math.max(0, T * T - a * a));
  const ex = dx / d, ey = dy / d;
  return P(H.x + a * ex - dir * h * ey, H.y + a * ey + dir * h * ex);
}

// vista laterale (ciclista verso destra), coordinate già posizionate nel riquadro sinistro
const OX = -130, OY = 30;
const BB = P(560 + OX, 520 + OY);
const SIDE = (() => {
  const o = (x, y) => P(x + OX, y + OY);
  const H = o(510, 300), A = o(588, 478), Af = o(466, 476);
  const Sh = o(686, 152), E = o(712, 252), Wr = o(782, 336);
  const K = ik(H, A, 205, 192, -1), Kf = ik(H, Af, 205, 192, -1);
  return {
    H, A, Af, Sh, E, Wr, K, Kf,
    heel: o(560, 500), toe: o(662, 510), heelF: o(438, 498), toeF: o(540, 508),
    head: o(730, 116), spindle: o(622, 520), spindleF: o(498, 520),
    rear: o(360, 545), front: o(790, 545), seat: o(505, 335), saddleA: o(468, 322), saddleB: o(542, 318),
    htTop: o(735, 340), htBot: o(750, 392), bar: o(772, 334), hood: o(792, 342),
  };
})();
const SIDE_LM = {
  acromion: P(SIDE.Sh.x + 3, SIDE.Sh.y - 8),
  elbow: P(SIDE.E.x - 3, SIDE.E.y + 2),
  wrist: P(SIDE.Wr.x - 9, SIDE.Wr.y + 3),
  troch: P(SIDE.H.x, SIDE.H.y),
  knee: P(lerp(SIDE.K.x, SIDE.H.x, 0.07), lerp(SIDE.K.y, SIDE.H.y, 0.07)),
  ankle: P(SIDE.A.x + 2, SIDE.A.y + 4),
  crank: P(lerp(BB.x, SIDE.spindle.x, 0.7), lerp(BB.y, SIDE.spindle.y, 0.7)),
};

// vista frontale
const FC = 400;
const FRONT = {
  pelvis: P(FC, 318), asisR: P(FC - 50, 300), asisL: P(FC + 50, 300), hipR: P(FC - 44, 330), hipL: P(FC + 44, 330),
  shR: P(FC - 82, 165), shL: P(FC + 82, 165), head: P(FC, 108),
  kneeR: P(FC - 60, 438), kneeL: P(FC + 58, 446), ankR: P(FC - 66, 545), ankL: P(FC + 64, 552),
  handR: P(FC - 118, 262), handL: P(FC + 118, 262),
};
const FRONT_LM = {
  asis: [FRONT.asisR, FRONT.asisL],
  patella: [P(FRONT.kneeR.x, FRONT.kneeR.y - 4), P(FRONT.kneeL.x, FRONT.kneeL.y - 4)],
  ankleF: [P(FRONT.ankR.x, FRONT.ankR.y - 4), P(FRONT.ankL.x, FRONT.ankL.y - 4)],
};

// ------------------------------------------------------------------ primitive
function stroke(ctx, pts, color, w, alpha = 1) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y); for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y); ctx.stroke(); ctx.restore();
}
function disc(ctx, p, r, color, alpha = 1) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
}
function sticker(ctx, p, scale = 1, r = 9) {
  if (scale <= 0) return;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(scale, scale);
  ctx.fillStyle = C.sticker; ctx.strokeStyle = '#0b0d12'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(-r * 0.35, -r * 0.35, r * 0.28, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function text(ctx, s, x, y, { size = 24, weight = 500, color = C.text, align = 'left', base = 'alphabetic' } = {}) {
  ctx.font = `${weight} ${size}px Inter, system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y);
}
function wrap(ctx, s, maxW, size, weight = 500) {
  ctx.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
  const words = s.split(' '), lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
function rrect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ------------------------------------------------------------------ ciclista laterale
function drawBike(ctx) {
  const S = SIDE;
  // rullo
  ctx.fillStyle = '#1a1e27'; rrect(ctx, S.rear.x - 70, S.rear.y + 112, 140, 16, 6); ctx.fill();
  stroke(ctx, [P(S.rear.x - 55, S.rear.y + 112), S.rear, P(S.rear.x + 55, S.rear.y + 112)], '#2a303c', 7);
  for (const c of [S.rear, S.front]) {
    ctx.strokeStyle = C.wheel; ctx.lineWidth = 12; ctx.beginPath(); ctx.arc(c.x, c.y, 116, 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = '#3a4252'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.x, c.y, 104, 0, Math.PI * 2); ctx.stroke();
    disc(ctx, c, 6, '#5b6476');
  }
  stroke(ctx, [S.rear, BB, S.seat, S.rear], C.frame, 9);
  stroke(ctx, [S.seat, S.htTop, S.htBot, BB], C.frame, 9);
  stroke(ctx, [S.htBot, S.front], C.frame, 8);
  stroke(ctx, [S.seat, P(S.seat.x - 6, S.saddleA.y + 6)], C.frame, 7);
  stroke(ctx, [S.saddleA, S.saddleB], '#20242c', 9);
  stroke(ctx, [S.htTop, S.bar], C.frame, 7);
  stroke(ctx, [S.bar, S.hood, P(S.hood.x + 6, S.hood.y + 28), P(S.hood.x - 6, S.hood.y + 36)], '#20242c', 7);
  disc(ctx, BB, 13, '#3a4252');
}
function drawSideRider(ctx, bones = 0, fleshAlpha = 1) {
  const S = SIDE;
  // lato lontano
  ctx.save(); ctx.globalAlpha = fleshAlpha;
  stroke(ctx, [BB, S.spindleF], '#6b7385', 7);
  stroke(ctx, [S.H, S.Kf], C.shortsFar, 44);
  stroke(ctx, [S.Kf, S.Af], C.skinFar, 32);
  stroke(ctx, [S.heelF, S.toeF], C.shoeFar, 20);
  ctx.restore();
  drawBike(ctx);
  ctx.save(); ctx.globalAlpha = fleshAlpha;
  // busto e testa
  stroke(ctx, [S.H, S.Sh], C.jersey, 66);
  stroke(ctx, [S.Sh, P(S.Sh.x + 22, S.Sh.y - 22)], C.skin, 24);
  disc(ctx, S.head, 31, C.skin);
  ctx.fillStyle = '#e8ebf1'; ctx.beginPath(); ctx.ellipse(S.head.x - 4, S.head.y - 14, 38, 24, -0.25, Math.PI, Math.PI * 2.05); ctx.fill();
  disc(ctx, P(S.head.x - 8, S.head.y + 2), 7, '#c48f68');
  ctx.fillStyle = '#14171d'; rrect(ctx, S.head.x + 8, S.head.y - 6, 26, 11, 5); ctx.fill();
  stroke(ctx, [P(S.head.x - 6, S.head.y - 2), P(S.head.x + 10, S.head.y - 1)], '#14171d', 3);
  // gamba vicina
  stroke(ctx, [S.H, S.K], C.shorts, 48);
  stroke(ctx, [S.K, S.A], C.skin, 34);
  stroke(ctx, [P(S.A.x - 4, S.A.y - 18), P(S.A.x + 2, S.A.y + 8)], '#f4f5f7', 30);
  stroke(ctx, [S.heel, S.toe], C.shoe, 22);
  // braccio
  stroke(ctx, [S.Sh, S.E], C.jersey, 30);
  stroke(ctx, [S.E, S.Wr], C.skin, 22);
  disc(ctx, S.Wr, 12, '#20242c');
  ctx.restore();
  // pedivella vicina
  stroke(ctx, [BB, S.spindle], '#9aa2b1', 8);
  disc(ctx, S.spindle, 6, '#c9ced8');
  if (bones > 0) drawSideBones(ctx, bones);
}
function boneLine(ctx, pts, w) { stroke(ctx, pts, '#4b5263', w + 4); stroke(ctx, pts, C.bone, w); }
function boneKnob(ctx, p, r) { disc(ctx, p, r + 2, '#4b5263'); disc(ctx, p, r, C.bone); }
function drawSideBones(ctx, a) {
  const S = SIDE, b = C.bone;
  ctx.save(); ctx.globalAlpha = a;
  // bacino
  ctx.strokeStyle = '#4b5263'; ctx.lineWidth = 8; ctx.beginPath(); ctx.ellipse(S.H.x - 6, S.H.y - 26, 34, 24, -0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = b; ctx.lineWidth = 4; ctx.stroke();
  // femore + trocantere
  boneLine(ctx, [S.H, S.K], 8); boneKnob(ctx, SIDE_LM.troch, 10);
  // tibia e perone + malleolo
  boneLine(ctx, [S.K, S.A], 8);
  boneLine(ctx, [P(S.K.x - 9, S.K.y + 8), P(S.A.x - 3, S.A.y)], 3);
  boneKnob(ctx, SIDE_LM.knee, 9); boneKnob(ctx, SIDE_LM.ankle, 8);
  // piede
  boneLine(ctx, [P(S.heel.x + 6, S.heel.y - 4), P(lerp(S.heel.x, S.toe.x, 0.66), lerp(S.heel.y, S.toe.y, 0.66) - 4), P(S.toe.x - 10, S.toe.y - 4)], 5);
  // spalla, omero, avambraccio
  boneLine(ctx, [P(S.Sh.x - 40, S.Sh.y + 10), SIDE_LM.acromion], 5); boneKnob(ctx, SIDE_LM.acromion, 7);
  boneLine(ctx, [S.Sh, S.E], 7); boneKnob(ctx, SIDE_LM.elbow, 8);
  boneLine(ctx, [S.E, S.Wr], 5); boneKnob(ctx, SIDE_LM.wrist, 6);
  ctx.restore();
}

// ------------------------------------------------------------------ ciclista frontale
function drawFrontRider(ctx, bones = 0, fleshAlpha = 1) {
  const F = FRONT;
  ctx.save(); ctx.globalAlpha = fleshAlpha;
  // gambe e scarpe (dietro la bici)
  stroke(ctx, [F.hipR, F.kneeR], C.shorts, 50); stroke(ctx, [F.hipL, F.kneeL], C.shorts, 50);
  stroke(ctx, [F.kneeR, F.ankR], C.skin, 36); stroke(ctx, [F.kneeL, F.ankL], C.skin, 36);
  for (const k of [F.kneeR, F.kneeL]) { ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.ellipse(k.x, k.y - 2, 10, 13, 0, 0, Math.PI * 2); ctx.fill(); }
  stroke(ctx, [P(F.ankR.x, F.ankR.y - 16), P(F.ankR.x, F.ankR.y + 4)], '#f4f5f7', 30);
  stroke(ctx, [P(F.ankL.x, F.ankL.y - 16), P(F.ankL.x, F.ankL.y + 4)], '#f4f5f7', 30);
  for (const a of [F.ankR, F.ankL]) { ctx.fillStyle = C.shoe; ctx.beginPath(); ctx.ellipse(a.x, a.y + 24, 20, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#9aa2b1'; ctx.lineWidth = 2; ctx.stroke(); }
  // busto visto da davanti: maglia con colletto e cerniera
  ctx.fillStyle = C.jersey; ctx.beginPath(); ctx.moveTo(F.shR.x, F.shR.y); ctx.lineTo(F.shL.x, F.shL.y); ctx.lineTo(F.hipL.x + 12, 330); ctx.lineTo(F.hipR.x - 12, 330); ctx.closePath(); ctx.fill();
  ctx.fillStyle = C.shorts; rrect(ctx, F.hipR.x - 22, 300, 132, 52, 16); ctx.fill();
  stroke(ctx, [P(FC, 172), P(FC, 318)], '#c9ced8', 3);
  stroke(ctx, [P(FC - 26, 160), P(FC, 182), P(FC + 26, 160)], '#1a3466', 6);
  stroke(ctx, [P(F.shR.x + 6, 205), P(F.shL.x - 6, 205)], '#ffffff', 5, 0.35);
  // braccia verso il manubrio
  stroke(ctx, [F.shR, F.handR], C.jersey, 28); stroke(ctx, [F.shL, F.handL], C.jersey, 28);
  stroke(ctx, [P(F.handR.x + 8, F.handR.y - 30), F.handR], C.skin, 20); stroke(ctx, [P(F.handL.x - 8, F.handL.y - 30), F.handL], C.skin, 20);
  // testa: viso, occhiali, bocca, casco con visiera
  stroke(ctx, [P(FC, 140), P(FC, 160)], C.skin, 24);
  disc(ctx, F.head, 33, C.skin);
  disc(ctx, P(FC - 34, F.head.y + 4), 7, C.skin); disc(ctx, P(FC + 34, F.head.y + 4), 7, C.skin);
  ctx.fillStyle = '#e8ebf1'; ctx.beginPath(); ctx.ellipse(FC, F.head.y - 12, 40, 28, 0, Math.PI, Math.PI * 2); ctx.fill();
  ctx.fillRect(FC - 40, F.head.y - 14, 80, 7);
  for (const dx of [-18, 0, 18]) { ctx.fillStyle = '#2f3646'; rrect(ctx, FC + dx - 4, F.head.y - 34, 8, 14, 3); ctx.fill(); }
  ctx.fillStyle = '#14171d'; rrect(ctx, FC - 30, F.head.y - 2, 60, 15, 7); ctx.fill();
  ctx.fillStyle = 'rgba(61,214,196,0.55)'; rrect(ctx, FC - 25, F.head.y + 1, 18, 5, 2); ctx.fill(); rrect(ctx, FC + 7, F.head.y + 1, 18, 5, 2); ctx.fill();
  stroke(ctx, [P(FC - 9, F.head.y + 22), P(FC + 9, F.head.y + 22)], '#8a5a3c', 3);
  // bici DAVANTI al ciclista: ruota, forcella, attacco, manubrio, mani sulle leve
  ctx.fillStyle = C.wheel; rrect(ctx, FC - 14, 380, 28, 270, 14); ctx.fill();
  disc(ctx, P(FC, 515), 8, '#5b6476');
  stroke(ctx, [P(FC - 18, 318), P(FC - 18, 515)], C.frame, 6); stroke(ctx, [P(FC + 18, 318), P(FC + 18, 515)], C.frame, 6);
  ctx.fillStyle = C.frame; rrect(ctx, FC - 16, 268, 32, 56, 8); ctx.fill();
  stroke(ctx, [P(FC - 132, 262), P(FC + 132, 262)], '#20242c', 10);
  stroke(ctx, [P(FC - 132, 262), P(FC - 132, 290)], '#20242c', 10); stroke(ctx, [P(FC + 132, 262), P(FC + 132, 290)], '#20242c', 10);
  disc(ctx, F.handR, 14, '#20242c'); disc(ctx, F.handL, 14, '#20242c');
  ctx.restore();
  if (bones > 0) {
    ctx.save(); ctx.globalAlpha = bones;
    const b = C.bone;
    ctx.strokeStyle = b; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(F.asisR.x - 6, F.asisR.y - 34); ctx.quadraticCurveTo(F.asisR.x - 14, F.asisR.y - 4, F.asisR.x, F.asisR.y); ctx.lineTo(FC - 16, 345); ctx.lineTo(FC + 16, 345); ctx.lineTo(F.asisL.x, F.asisL.y); ctx.quadraticCurveTo(F.asisL.x + 14, F.asisL.y - 4, F.asisL.x + 6, F.asisL.y - 34); ctx.stroke();
    boneKnob(ctx, F.asisR, 7); boneKnob(ctx, F.asisL, 7);
    boneLine(ctx, [F.hipR, F.kneeR], 8); boneLine(ctx, [F.hipL, F.kneeL], 8);
    boneLine(ctx, [F.kneeR, F.ankR], 8); boneLine(ctx, [F.kneeL, F.ankL], 8);
    for (const k of [F.kneeR, F.kneeL]) { ctx.fillStyle = '#4b5263'; ctx.beginPath(); ctx.ellipse(k.x, k.y - 4, 13, 16, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = b; ctx.beginPath(); ctx.ellipse(k.x, k.y - 4, 11, 14, 0, 0, Math.PI * 2); ctx.fill(); }
    for (const k of [F.ankR, F.ankL]) { boneKnob(ctx, P(k.x - 12, k.y), 5); boneKnob(ctx, P(k.x + 12, k.y + 2), 5); }
    ctx.restore();
  }
}

// ------------------------------------------------------------------ lente con dito e adesivo
const LENS = { x: 1040, y: 250, r: 178, zoom: 2.6 };
function drawLens(ctx, drawScene, focus, p, extraStickers = []) {
  const z = LENS.zoom;
  ctx.save();
  ctx.beginPath(); ctx.arc(LENS.x, LENS.y, LENS.r, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#e4e0d8'; ctx.fillRect(LENS.x - LENS.r, LENS.y - LENS.r, LENS.r * 2, LENS.r * 2);
  ctx.translate(LENS.x, LENS.y); ctx.scale(z, z); ctx.translate(-focus.x, -focus.y);
  drawScene(ctx, lerp(0.2, 0.95, seg(p, 0.05, 0.3)), lerp(1, 0.55, seg(p, 0.05, 0.3)));
  for (const s of extraStickers) sticker(ctx, s, 1);
  // anello pulsante sul punto
  const pulse = 0.5 + 0.5 * Math.sin(p * 40);
  ctx.strokeStyle = C.accent; ctx.lineWidth = 2 / 1; ctx.globalAlpha = (1 - seg(p, 0.6, 0.7)) * (0.5 + 0.5 * pulse);
  ctx.beginPath(); ctx.arc(focus.x, focus.y, 14 + 3 * pulse, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
  // dito che palpa
  const inT = seg(p, 0.25, 0.42), outT = seg(p, 0.6, 0.72);
  const press = p > 0.42 && p < 0.6 ? Math.sin((p - 0.42) * 70) * 2.2 : 0;
  const dist = lerp(70, 6, inT) + lerp(0, 80, outT);
  const ang = -0.75;
  const fx = focus.x + Math.cos(ang) * dist + press, fy = focus.y - Math.sin(ang) * dist + press * 0.5;
  if (outT < 1) {
    ctx.save(); ctx.translate(fx, fy); ctx.rotate(-ang + Math.PI / 2);
    ctx.fillStyle = '#e7b48d'; rrect(ctx, -8, 0, 16, 60, 8); ctx.fill();
    ctx.fillStyle = '#f6d7c3'; rrect(ctx, -5, 3, 10, 12, 4); ctx.fill();
    ctx.restore();
  }
  // adesivo che si attacca
  const st = seg(p, 0.62, 0.68);
  const pop = st < 1 ? st * 1.25 : 1 + 0.08 * Math.max(0, 1 - (p - 0.68) * 12);
  sticker(ctx, focus, Math.min(pop, 1.25));
  ctx.restore();
  ctx.strokeStyle = C.accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(LENS.x, LENS.y, LENS.r, 0, Math.PI * 2); ctx.stroke();
}

// ------------------------------------------------------------------ layout comune
function chrome(ctx, W, H, t, s) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W * 0.35, H * 0.45, 50, W * 0.35, H * 0.45, 700);
  g.addColorStop(0, '#151a24'); g.addColorStop(1, C.bg); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // marchio
  ctx.save(); ctx.translate(36, 34);
  ctx.strokeStyle = C.accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(8, 14, 7, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(28, 14, 7, 0, 7); ctx.stroke();
  ctx.strokeStyle = C.accent2; ctx.beginPath(); ctx.moveTo(8, 14); ctx.lineTo(15, 2); ctx.lineTo(24, 2); ctx.lineTo(28, 14); ctx.stroke();
  ctx.restore();
  text(ctx, 'BikeMotion Fit', 82, 46, { size: 18, weight: 700 });
  text(ctx, 'Tutorial · posizionamento degli adesivi', 82, 66, { size: 14, color: C.muted });
  // barra di avanzamento
  ctx.fillStyle = '#1c212b'; ctx.fillRect(0, H - 6, W, 6);
  ctx.fillStyle = C.accent; ctx.fillRect(0, H - 6, W * (t / TOTAL), 6);
}
function subtitles(ctx, W, H, s, local) {
  const a = seg(local, 0, 0.35);
  const lines = wrap(ctx, s.caption, W - 200, 25, 500).slice(0, 3);
  const h = lines.length * 34 + 26;
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(8,10,14,0.82)'; rrect(ctx, 80, H - 26 - h, W - 160, h, 14); ctx.fill();
  lines.forEach((l, i) => text(ctx, l, W / 2, H - 26 - h + 40 + i * 34, { size: 25, weight: 500, align: 'center' }));
  ctx.restore();
}
function sidePanel(ctx, s, local) {
  const a = seg(local, 0.1, 0.5);
  ctx.save(); ctx.globalAlpha = a;
  const x = 868, y = 462;
  if (s.step) text(ctx, `${s.kind === 'front' ? 'Vista frontale' : 'Vista laterale'} · punto ${s.step} di ${s.steps}`, x, y, { size: 16, weight: 600, color: C.accent });
  const lines = wrap(ctx, s.title, 380, 30, 700);
  lines.forEach((l, i) => text(ctx, l, x, y + 36 + i * 34, { size: 30, weight: 700 }));
  let yy = y + 36 + lines.length * 34;
  if (s.where) for (const l of wrap(ctx, s.where, 380, 19, 500)) { text(ctx, l, x, yy, { size: 19 }); yy += 24; }
  if (s.tech) text(ctx, `nome anatomico: ${s.tech}`, x, yy + 4, { size: 14, color: C.muted });
  ctx.restore();
}

// trasformazioni che fanno stare il ciclista nel riquadro chiaro
const ST = { cx: 430, s: 0.8, dy: 40 }, FT = { cx: FC, s: 0.85, dy: 47 };
const tp = (T, p) => P(T.cx + (p.x - T.cx) * T.s, T.dy + p.y * T.s);
function withT(ctx, T, fn) { ctx.save(); ctx.translate(T.cx * (1 - T.s), T.dy); ctx.scale(T.s, T.s); fn(); ctx.restore(); }

/** Sfondo chiaro dietro il ciclista: kit scuro e ossa restano leggibili. */
function studio(ctx, a = 1) {
  ctx.save(); ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, 90, 0, 600);
  g.addColorStop(0, '#ebe7df'); g.addColorStop(1, '#d6d1c7');
  ctx.fillStyle = g; rrect(ctx, 36, 92, 790, 512, 22); ctx.fill();
  ctx.restore();
}

// ------------------------------------------------------------------ scene
function placedSide(sceneIdx) {
  return SCENES.slice(0, sceneIdx).filter((s) => s.kind === 'side').map((s) => SIDE_LM[s.point]);
}
function placedFront(sceneIdx) {
  return SCENES.slice(0, sceneIdx).filter((s) => s.kind === 'front').flatMap((s) => FRONT_LM[s.point]);
}

export function drawTutorial(ctx, t, W = 1280, H = 720) {
  t = Math.max(0, Math.min(TOTAL - 1e-3, t));
  const { i, s, local, p } = sceneAt(t);
  chrome(ctx, W, H, t, s);
  const fadeIn = seg(local, 0, 0.4);

  if (s.kind === 'title' || s.kind === 'end') {
    ctx.save(); ctx.globalAlpha = 0.35 * fadeIn;
    ctx.translate(-60, 40); drawSideRider(ctx, 0.4, 1);
    for (const q of Object.values(SIDE_LM)) sticker(ctx, q, s.kind === 'end' ? 1 : seg(local, 0.6, 1.4));
    ctx.restore();
    ctx.save(); ctx.globalAlpha = fadeIn;
    text(ctx, s.kind === 'end' ? '✓' : 'Tutorial', 820, 250, { size: s.kind === 'end' ? 64 : 22, weight: 700, color: s.kind === 'end' ? C.ok : C.accent });
    const tl = wrap(ctx, s.title, 400, 46, 700);
    tl.forEach((l, k) => text(ctx, l, 820, 310 + k * 54, { size: 46, weight: 700 }));
    text(ctx, s.kind === 'end' ? 'Adesivi pronti: 7 + 7 + 6' : 'circa 2 minuti e mezzo · 20 adesivi', 820, 310 + tl.length * 54 + 10, { size: 20, color: C.muted });
    ctx.restore();
  } else if (s.kind === 'materials') {
    ctx.save(); ctx.globalAlpha = fadeIn;
    const x0 = 140, y0 = 150;
    ctx.fillStyle = '#f4f5f7'; rrect(ctx, x0, y0, 420, 300, 18); ctx.fill();
    const cols = ['#5cff3a', '#f2ff2e', '#ff7a1a', '#ff2ea6'];
    cols.forEach((c, r) => { for (let k = 0; k < 6; k++) { const ap = seg(local, 0.3 + (r * 6 + k) * 0.04, 0.5 + (r * 6 + k) * 0.04); ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x0 + 55 + k * 62, y0 + 55 + r * 66, 22 * ap, 0, 7); ctx.fill(); } });
    // righello
    ctx.fillStyle = '#e8ebf1'; rrect(ctx, x0, y0 + 330, 420, 46, 8); ctx.fill();
    for (let k = 0; k <= 20; k++) stroke(ctx, [P(x0 + 10 + k * 20, y0 + 330), P(x0 + 10 + k * 20, y0 + 330 + (k % 5 ? 12 : 22))], '#333', 2);
    text(ctx, '1,5 – 2 cm', x0 + 330, y0 + 368, { size: 16, weight: 700, color: '#111' });
    ctx.restore();
    ctx.save(); ctx.globalAlpha = seg(local, 0.8, 1.6);
    text(ctx, 'Ti servono', 700, 190, { size: 18, weight: 600, color: C.accent });
    const rows = [['7', 'lato destro'], ['7', 'lato sinistro'], ['6', 'vista frontale']];
    rows.forEach(([n, l], k) => { text(ctx, n, 700, 250 + k * 62, { size: 44, weight: 700 }); text(ctx, l, 760, 248 + k * 62, { size: 24, color: C.muted }); });
    text(ctx, 'Colore fluo, ben visibile', 700, 450, { size: 18, color: C.text });
    text(ctx, 'Grandi come una moneta (1,5–2 cm)', 700, 478, { size: 18, color: C.muted });
    ctx.restore();
  } else if (s.kind === 'rules') {
    studio(ctx, fadeIn);
    withT(ctx, ST, () => {
      ctx.save(); ctx.globalAlpha = fadeIn; drawSideRider(ctx, 0, 1); ctx.restore();
      // pedivella a ore 3 evidenziata
      ctx.save(); ctx.globalAlpha = seg(local, 0.5, 1) * (0.6 + 0.4 * Math.sin(local * 5));
      ctx.strokeStyle = '#0f8f80'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(BB.x, BB.y, 80, -0.5, 0.5); ctx.stroke();
      ctx.fillStyle = 'rgba(235,231,223,0.92)'; rrect(ctx, BB.x + 86, BB.y - 18, 156, 34, 10); ctx.fill();
      text(ctx, 'pedale avanti', BB.x + 98, BB.y + 6, { size: 22, weight: 700, color: '#0f8f80' });
      ctx.restore();
    });
    const items = ['Seduto in sella, sul rullo', 'Pedale tutto in avanti', 'Su pelle o vestiti aderenti', 'Premi bene ogni adesivo', 'Meglio con un aiutante'];
    items.forEach((it, k) => {
      const a = seg(local, 0.6 + k * 0.55, 1.1 + k * 0.55);
      ctx.save(); ctx.globalAlpha = a;
      disc(ctx, P(890, 168 + k * 58), 15, 'rgba(74,222,128,0.15)');
      text(ctx, '✓', 890, 175 + k * 58, { size: 18, weight: 700, color: C.ok, align: 'center' });
      text(ctx, it, 920, 176 + k * 58, { size: 22 });
      ctx.restore();
    });
  } else if (s.kind === 'side') {
    const focus = SIDE_LM[s.point];
    const placed = placedSide(i);
    studio(ctx);
    withT(ctx, ST, () => {
      drawSideRider(ctx, 0.25 * seg(local, 0, 0.8), 1);
      for (const q of placed) sticker(ctx, q, 1);
      sticker(ctx, focus, seg(p, 0.62, 0.68));
    });
    // collegamento punto → lente
    const fm = tp(ST, focus);
    ctx.save(); ctx.globalAlpha = seg(p, 0.02, 0.12);
    ctx.strokeStyle = 'rgba(15,143,128,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    const ang = Math.atan2(fm.y - LENS.y, fm.x - LENS.x);
    ctx.beginPath(); ctx.moveTo(fm.x, fm.y); ctx.lineTo(LENS.x + Math.cos(ang) * LENS.r, LENS.y + Math.sin(ang) * LENS.r); ctx.stroke();
    ctx.setLineDash([]); ctx.strokeStyle = '#0f8f80'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(fm.x, fm.y, 18, 0, 7); ctx.stroke();
    drawLens(ctx, (c, bones, flesh) => drawSideRider(c, bones, flesh), focus, p, placed);
    ctx.restore();
    sidePanel(ctx, s, local);
  } else if (s.kind === 'mirror') {
    const flip = Math.cos(seg(p, 0.15, 0.65) * Math.PI);
    studio(ctx);
    withT(ctx, ST, () => {
      ctx.translate(430, 0); ctx.scale(flip, 1); ctx.translate(-430, 0);
      drawSideRider(ctx, 0.15, 1);
      for (const q of Object.values(SIDE_LM)) sticker(ctx, q, flip < 0 ? seg(p, 0.65, 0.85) : 1);
    });
    ctx.save(); ctx.globalAlpha = fadeIn;
    text(ctx, '↺', 1010, 280, { size: 120, weight: 400, color: C.accent, align: 'center' });
    text(ctx, 'Stessi 7 punti', 1010, 360, { size: 30, weight: 700, align: 'center' });
    text(ctx, 'sull\'altro lato', 1010, 396, { size: 22, color: C.muted, align: 'center' });
    ctx.restore();
  } else if (s.kind === 'front') {
    const pts = FRONT_LM[s.point];
    const placed = placedFront(i);
    studio(ctx);
    withT(ctx, FT, () => {
      drawFrontRider(ctx, 0.25 * seg(local, 0, 0.8), 1);
      for (const q of placed) sticker(ctx, q, 1);
      for (const q of pts) sticker(ctx, q, seg(p, 0.62, 0.68));
    });
    ctx.save(); ctx.globalAlpha = seg(p, 0.02, 0.12);
    ctx.strokeStyle = 'rgba(15,143,128,0.9)'; ctx.lineWidth = 2; ctx.setLineDash([6, 6]);
    const focus = pts[1], fm = tp(FT, focus);
    const ang = Math.atan2(fm.y - LENS.y, fm.x - LENS.x);
    ctx.beginPath(); ctx.moveTo(fm.x, fm.y); ctx.lineTo(LENS.x + Math.cos(ang) * LENS.r, LENS.y + Math.sin(ang) * LENS.r); ctx.stroke();
    ctx.setLineDash([]);
    for (const q of pts) { const m = tp(FT, q); ctx.strokeStyle = '#0f8f80'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(m.x, m.y, 18, 0, 7); ctx.stroke(); }
    drawLens(ctx, (c, bones, flesh) => drawFrontRider(c, bones, flesh), focus, p, placed);
    ctx.restore();
    sidePanel(ctx, s, local);
  } else if (s.kind === 'mistakes') {
    const cards = [
      { label: 'Vestiti larghi', sub: 'l\'adesivo si sposta' },
      { label: 'Colore simile', sub: 'non si distingue' },
      { label: 'Coperto', sub: 'da braccio o manubrio' },
      { label: 'Così va bene', sub: 'pelle o tessuto aderente', good: true },
    ];
    cards.forEach((c, k) => {
      const a = seg(local, 0.2 + k * 0.9, 0.8 + k * 0.9);
      const x = 90 + k * 280, y = 150;
      ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 20);
      ctx.fillStyle = C.panel; rrect(ctx, x, y, 250, 300, 18); ctx.fill();
      ctx.strokeStyle = c.good ? 'rgba(74,222,128,0.5)' : 'rgba(248,113,113,0.45)'; ctx.lineWidth = 2; rrect(ctx, x, y, 250, 300, 18); ctx.stroke();
      // illustrazione
      const cx = x + 125, cy = y + 120;
      if (k === 0) { ctx.fillStyle = C.jersey; ctx.beginPath(); ctx.moveTo(cx - 70, cy - 50); for (let j = 0; j <= 10; j++) ctx.lineTo(cx - 70 + j * 14, cy + 50 + Math.sin(j + local * 3) * 8); ctx.lineTo(cx + 70, cy - 50); ctx.closePath(); ctx.fill(); sticker(ctx, P(cx + 18 + Math.sin(local * 3) * 10, cy + 10), 1.3); }
      if (k === 1) { ctx.fillStyle = '#8fdc4a'; rrect(ctx, cx - 70, cy - 55, 140, 110, 12); ctx.fill(); sticker(ctx, P(cx, cy), 1.3); }
      if (k === 2) { stroke(ctx, [P(cx - 70, cy - 30), P(cx + 60, cy + 40)], C.skin, 34); sticker(ctx, P(cx - 10, cy + 6), 1.3); stroke(ctx, [P(cx - 80, cy + 10), P(cx + 70, cy - 10)], C.jersey, 30); }
      if (k === 3) { stroke(ctx, [P(cx, cy - 60), P(cx, cy + 60)], '#3a4150', 60); sticker(ctx, P(cx, cy), 1.3); }
      disc(ctx, P(x + 215, y + 32), 18, c.good ? 'rgba(74,222,128,0.18)' : 'rgba(248,113,113,0.18)');
      text(ctx, c.good ? '✓' : '✕', x + 215, y + 39, { size: 20, weight: 700, color: c.good ? C.ok : C.bad, align: 'center' });
      text(ctx, c.label, x + 24, y + 238, { size: 24, weight: 700 });
      text(ctx, c.sub, x + 24, y + 268, { size: 17, color: C.muted });
      ctx.restore();
    });
  } else if (s.kind === 'app') {
    ctx.save(); ctx.globalAlpha = fadeIn;
    // telefono orizzontale
    const x = 170, y = 150, w = 620, h = 320;
    ctx.fillStyle = '#05060a'; rrect(ctx, x - 14, y - 14, w + 28, h + 28, 34); ctx.fill();
    ctx.save(); rrect(ctx, x, y, w, h, 22); ctx.clip();
    ctx.fillStyle = '#d9d4cc'; ctx.fillRect(x, y, w, h);
    ctx.translate(x + 70, y + 8); ctx.scale(0.5, 0.5); ctx.translate(-120, -60);
    drawSideRider(ctx, 0, 1);
    for (const q of Object.values(SIDE_LM)) { sticker(ctx, q, 1.2); ctx.strokeStyle = C.sticker; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(q.x, q.y, 22, 0, 7); ctx.stroke(); }
    ctx.restore();
    // chip
    const n = Math.min(7, Math.floor(seg(local, 1.2, 3.2) * 7));
    ctx.fillStyle = 'rgba(12,14,19,0.85)'; rrect(ctx, x + 16, y + 16, 190, 40, 20); ctx.fill();
    text(ctx, `${n === 7 ? '✓' : '!'} Adesivi ${n}/7`, x + 34, y + 43, { size: 20, weight: 700, color: n === 7 ? C.ok : C.sticker });
    ctx.fillStyle = 'rgba(12,14,19,0.85)'; rrect(ctx, x + w - 170, y + h - 56, 150, 40, 20); ctx.fill();
    text(ctx, 'Tara colore', x + w - 95, y + h - 29, { size: 18, weight: 600, align: 'center' });
    ctx.restore();
    ctx.save(); ctx.globalAlpha = seg(local, 0.6, 1.2);
    text(ctx, '1', 880, 200, { size: 36, weight: 700, color: C.accent }); text(ctx, 'Tocca "Tara colore"', 920, 198, { size: 22 });
    text(ctx, '2', 880, 270, { size: 36, weight: 700, color: C.accent }); text(ctx, 'Tocca un adesivo', 920, 268, { size: 22 });
    text(ctx, '3', 880, 340, { size: 36, weight: 700, color: C.accent }); text(ctx, 'Deve vedere 7 adesivi su 7', 920, 338, { size: 22 });
    ctx.restore();
  }
  subtitles(ctx, W, H, s, local);
}
