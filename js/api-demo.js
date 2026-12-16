// 데모 모드: Firebase 없이 화면을 미리 볼 수 있도록 '가짜 데이터'를 브라우저 안에서만 만들어요.
// 새로고침하면 처음 상태로 돌아가고, 어디에도 저장되지 않아요.

export const mode = 'demo';

const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn());
const clone = (x) => JSON.parse(JSON.stringify(x, (k, v) => v), (k, v) => (k === 'createdAt' && v ? new Date(v) : v));
let seq = 1;
const newId = (p) => `${p}${Date.now().toString(36)}${seq++}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const now = Date.now();
const store = {
  exhibitions: [
    { id: 'demo', className: '1학년 3반', title: '데이터로 말해요 · 탐구 결과물 전시회', isOpen: true, createdAt: new Date(now - 864e5) },
    { id: 'demo2', className: '1학년 4반', title: '탐구 결과물 전시회 (준비 중)', isOpen: false, createdAt: new Date(now - 2 * 864e5) },
  ],
  works: {}, submissions: {}, comments: {}, guestbook: {},
};
const bucket = (name, exId) => (store[name][exId] ||= []);

const TOPICS = [
  { title: '잠을 많이 자면 집중이 잘될까?', hypo: '전날 수면 시간이 길수록 1교시 집중력 테스트 점수가 높을 것이다.', labels: ['5시간↓', '6시간', '7시간', '8시간', '9시간↑'], data: [52, 61, 70, 78, 74], unit: '집중력 점수(점)', result: '8시간까지는 점수가 꾸준히 올랐지만 9시간 이상에서는 오히려 조금 떨어졌다.' },
  { title: '급식 잔반은 요일마다 다를까?', hypo: '좋아하는 메뉴가 많은 금요일에 잔반이 가장 적을 것이다.', labels: ['월', '화', '수', '목', '금'], data: [38, 31, 22, 34, 19], unit: '잔반량(kg)', result: '수요일(특식)과 금요일에 잔반이 적었다. 메뉴 선호도가 잔반량에 영향을 준다.' },
  { title: '계단 vs 엘리베이터, 누가 더 빠를까?', hypo: '3층까지는 계단이 엘리베이터보다 빠를 것이다.', labels: ['2층', '3층', '4층', '5층'], data: [21, 34, 52, 71], unit: '계단 이동 시간(초)', result: '엘리베이터 대기 시간을 포함하면 3층까지는 계단이 더 빨랐다.' },
  { title: '스마트폰 사용 시간과 기분', hypo: '하루 스마트폰 사용 시간이 길수록 저녁 기분 점수가 낮을 것이다.', labels: ['1h↓', '1~2h', '2~3h', '3~4h', '4h↑'], data: [7.8, 7.5, 6.9, 6.1, 5.4], unit: '기분 점수(10점)', result: '사용 시간이 늘수록 기분 점수가 낮아지는 경향이 있었지만, 원인인지는 더 알아봐야 한다.' },
  { title: '기온이 오르면 아이스크림이 더 팔릴까?', hypo: '최고 기온이 높을수록 매점 아이스크림 판매량이 늘 것이다.', labels: ['18℃', '22℃', '26℃', '30℃', '34℃'], data: [24, 41, 66, 98, 121], unit: '판매량(개)', result: '기온과 판매량은 뚜렷한 양의 상관관계를 보였다.' },
  { title: '교실 공기, 언제 가장 답답할까?', hypo: '점심시간 직후 교실 이산화탄소 농도가 가장 높을 것이다.', labels: ['1교시', '3교시', '점심후', '5교시', '7교시'], data: [820, 1350, 1720, 1480, 1610], unit: 'CO₂ 농도(ppm)', result: '환기하지 않은 쉬는 시간 뒤 농도가 크게 올랐다. 쉬는 시간마다 환기가 필요하다.' },
  { title: '등굣길, 몇 시에 가장 붐빌까?', hypo: '8시 10분 무렵 정문 앞 보행자가 가장 많을 것이다.', labels: ['7:40', '7:50', '8:00', '8:10', '8:20'], data: [35, 72, 148, 196, 88], unit: '1분당 보행자(명)', result: '8시 10분에 가장 붐볐다. 5분만 일찍 나와도 훨씬 여유롭다.' },
  { title: '음악을 들으면 암기가 잘될까?', hypo: '가사 없는 음악을 들을 때 단어 암기 점수가 가장 높을 것이다.', labels: ['무음', '클래식', '가요', '백색소음'], data: [16.2, 17.1, 12.4, 16.8], unit: '암기 단어 수(개)', result: '가사 있는 가요는 암기를 방해했고, 클래식과 백색소음은 무음과 비슷하거나 조금 나았다.' },
];

function wrapText(g, text, x, y, maxW, lineH) {
  let line = '';
  for (const ch of text) {
    if (g.measureText(line + ch).width > maxW) { g.fillText(line, x, y); line = ch; y += lineH; } else line += ch;
  }
  if (line) g.fillText(line, x, y);
  return y + lineH;
}

function drawPoster(i, t) {
  const W = 2400, H = 3200;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const hue = [212, 152, 24, 280, 192, 340, 42, 110][i % 8];
  const font = (s, wt = 700) => `${wt} ${s}px "Pretendard Variable", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif`;
  g.fillStyle = `hsl(${hue} 40% 97%)`; g.fillRect(0, 0, W, H);
  g.fillStyle = `hsl(${hue} 45% 32%)`; g.fillRect(0, 0, W, 380);
  g.fillStyle = 'rgba(255,255,255,.8)'; g.font = font(54, 500); g.fillText(`탐구 ${i + 1}모둠`, 130, 130);
  g.fillStyle = '#fff'; g.font = font(110); g.fillText(t.title, 130, 280);

  g.fillStyle = `hsl(${hue} 45% 32%)`; g.font = font(68); g.fillText('■ 가설', 130, 560);
  g.fillStyle = '#222'; g.font = font(56, 400);
  wrapText(g, t.hypo, 130, 660, 2140, 82);

  // 막대그래프
  const x0 = 300, y0 = 2300, cw = 1900, chH = 1300;
  const max = Math.max(...t.data) * 1.15;
  g.strokeStyle = '#333'; g.lineWidth = 6;
  g.beginPath(); g.moveTo(x0, y0 - chH); g.lineTo(x0, y0); g.lineTo(x0 + cw, y0); g.stroke();
  g.font = font(40, 400); g.fillStyle = '#555';
  for (let k = 0; k <= 4; k++) {
    const yy = y0 - (chH * k) / 4;
    g.strokeStyle = '#ddd'; g.lineWidth = 2; g.beginPath(); g.moveTo(x0, yy); g.lineTo(x0 + cw, yy); g.stroke();
    g.fillText(String(Math.round((max * k) / 4)), x0 - 140, yy + 14);
  }
  const bw = cw / t.data.length;
  t.data.forEach((v, k) => {
    const bh = (v / max) * chH;
    const bx = x0 + bw * k + bw * 0.2;
    g.fillStyle = `hsl(${hue} 55% ${45 + k * 5}%)`;
    g.fillRect(bx, y0 - bh, bw * 0.6, bh);
    g.fillStyle = '#222'; g.font = font(48, 700);
    g.fillText(String(v), bx + bw * 0.3 - g.measureText(String(v)).width / 2, y0 - bh - 24);
    g.font = font(46, 500);
    g.fillText(t.labels[k], bx + bw * 0.3 - g.measureText(t.labels[k]).width / 2, y0 + 70);
  });
  g.save(); g.translate(150, y0 - chH / 2); g.rotate(-Math.PI / 2);
  g.font = font(44, 600); g.fillStyle = '#444'; g.fillText(t.unit, -g.measureText(t.unit).width / 2, 0); g.restore();

  g.fillStyle = `hsl(${hue} 45% 32%)`; g.font = font(68); g.fillText('■ 결론', 130, 2620);
  g.fillStyle = '#222'; g.font = font(56, 400);
  wrapText(g, t.result, 130, 2720, 2140, 82);

  g.fillStyle = '#777'; g.font = font(26, 400);
  g.fillText('※ 자료: 학급 설문 및 직접 측정 (n=35). 이 작은 글씨가 또렷하게 보이면 확대 기능이 잘 작동하는 거예요!', 130, H - 70);
  return c;
}

async function canvasToUrl(canvas, w, h) {
  let src = canvas;
  if (w) {
    src = document.createElement('canvas');
    src.width = w; src.height = h;
    const g = src.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(canvas, 0, 0, w, h);
  }
  const blob = await new Promise((r) => src.toBlob(r, 'image/jpeg', 0.88));
  return URL.createObjectURL(blob);
}

const ready = (async () => {
  try { await document.fonts?.load?.('700 40px "Pretendard Variable"'); } catch { /* 글꼴이 없어도 괜찮아요 */ }
  const works = bucket('works', 'demo');
  for (let i = 0; i < TOPICS.length; i++) {
    const poster = drawPoster(i, TOPICS[i]);
    works.push({
      id: `w${i + 1}`, number: i + 1, title: TOPICS[i].title,
      description: `가설: ${TOPICS[i].hypo}\n결론: ${TOPICS[i].result}`,
      imageUrl: await canvasToUrl(poster), thumbUrl: await canvasToUrl(poster, 750, 1000),
      width: 2400, height: 3200, createdAt: new Date(now - 3600e3),
    });
  }
  const sampleComments = ['그래프가 한눈에 들어와요!', '주제가 정말 흥미로워요 👍', '표본 수를 조금 더 늘리면 더 설득력 있을 것 같아요.', '결론이 깔끔해요.', '저도 궁금했던 주제라 재밌게 봤어요.'];
  const cm = bucket('comments', 'demo');
  works.forEach((w, i) => {
    for (let k = 0; k < (i % 3) + 1; k++) {
      cm.push({ id: newId('c'), workId: w.id, text: sampleComments[(i + k) % sampleComments.length], studentId: `103${String(10 + i + k).padStart(2, '0')}`, createdAt: new Date(now - (i * 3 + k) * 600e3) });
    }
  });
  const gb = bucket('guestbook', 'demo');
  ['모두 수고했어요! 친구들 탐구가 이렇게 다양한지 몰랐어요.', '그래프 그리는 방법을 많이 배웠어요.', '다음 탐구 때 참고할게요 :)', '전시회 최고!'].forEach((text, k) =>
    gb.push({ id: newId('g'), text, studentId: `1030${k + 1}`, createdAt: new Date(now - k * 900e3) }));
  // 교사 화면 미리보기용 가짜 채점표 14장
  const subs = bucket('submissions', 'demo');
  for (let s = 0; s < 14; s++) {
    const own = s % 3 === 0 ? '' : works[s % works.length].id;
    const scores = {};
    works.forEach((w, i) => { if (w.id !== own) scores[w.id] = [0, 1, 2, 3, 4].map((c) => Math.max(1, Math.min(5, Math.round(3 + ((i * 7 + c * 3 + s) % 5) / 2 - (i % 4 === 1 ? 1 : 0))))); });
    const pool = works.map((w) => w.id).filter((id) => id !== own).sort((a, b) => ((a.charCodeAt(1) * (s + 3)) % 7) - ((b.charCodeAt(1) * (s + 3)) % 7));
    subs.push({ id: newId('s'), studentId: `103${String(s + 1).padStart(2, '0')}`, ownWorkId: own, scores, top3: pool.slice(0, 3), createdAt: new Date(now - (14 - s) * 300e3) });
  }
})();

function live(getter, cb) {
  const fn = () => cb(getter());
  listeners.add(fn);
  ready.then(fn);
  return () => listeners.delete(fn);
}
const strip = (list) => list.map(({ studentId, ...rest }) => rest);

/* ---------------- 학생 화면 ---------------- */
export const watchExhibition = (exId, cb) => live(() => clone(store.exhibitions.find((e) => e.id === exId) || null), cb);
export const watchWorks = (exId, cb) => live(() => clone([...bucket('works', exId)].sort((a, b) => a.number - b.number)), cb);
export const watchComments = (exId, cb) => live(() => strip(clone(bucket('comments', exId))).sort((a, b) => b.createdAt - a.createdAt), cb);
export const watchGuestbook = (exId, cb) => live(() => strip(clone(bucket('guestbook', exId))).sort((a, b) => b.createdAt - a.createdAt), cb);

function assertOpen(exId) {
  const ex = store.exhibitions.find((e) => e.id === exId);
  if (!ex || !ex.isOpen) throw Object.assign(new Error('전시가 닫혀 있어요'), { code: 'permission-denied' });
}
export async function submitScoresheet(exId, data) {
  await sleep(500); assertOpen(exId);
  bucket('submissions', exId).push({ id: newId('s'), ...clone(data), createdAt: new Date() }); emit();
}
export async function addComment(exId, workId, text, studentId) {
  await sleep(250); assertOpen(exId);
  bucket('comments', exId).push({ id: newId('c'), workId, text, studentId, createdAt: new Date() }); emit();
}
export async function addGuestbook(exId, text, studentId) {
  await sleep(250); assertOpen(exId);
  bucket('guestbook', exId).push({ id: newId('g'), text, studentId, createdAt: new Date() }); emit();
}

/* ---------------- 교사 화면 ---------------- */
let user = null;
const authCbs = new Set();
export function onAuthChange(cb) { authCbs.add(cb); cb(user); return () => authCbs.delete(cb); }
export async function signIn() { user = { email: 'teacher@example.com', name: '데모 선생님' }; authCbs.forEach((f) => f(user)); }
export async function signOutUser() { user = null; authCbs.forEach((f) => f(user)); }

export async function listExhibitions() { await ready; return clone(store.exhibitions).sort((a, b) => b.createdAt - a.createdAt); }
export async function createExhibition({ className, title }) {
  const id = newId('ex');
  store.exhibitions.push({ id, className, title, isOpen: false, createdAt: new Date() }); emit();
  return id;
}
export async function updateExhibition(exId, patch) { Object.assign(store.exhibitions.find((e) => e.id === exId), patch); emit(); }
export async function deleteExhibition(exId) {
  store.exhibitions = store.exhibitions.filter((e) => e.id !== exId);
  for (const k of ['works', 'submissions', 'comments', 'guestbook']) delete store[k][exId];
  emit();
}
export async function listWorks(exId) { await ready; return clone([...bucket('works', exId)].sort((a, b) => a.number - b.number)); }
export async function uploadWork(exId, processed, meta, onProgress) {
  for (let p = 1; p <= 5; p++) { await sleep(120); onProgress && onProgress(p / 5); }
  const id = newId('w');
  bucket('works', exId).push({
    id, ...meta, imageUrl: URL.createObjectURL(processed.large.blob), thumbUrl: URL.createObjectURL(processed.thumb.blob),
    width: processed.large.width, height: processed.large.height, createdAt: new Date(),
  });
  emit();
  return id;
}
export async function updateWork(exId, workId, patch) { Object.assign(bucket('works', exId).find((w) => w.id === workId), patch); emit(); }
export async function deleteWork(exId, work) { store.works[exId] = bucket('works', exId).filter((w) => w.id !== work.id); emit(); }
export async function listSubmissions(exId) { await ready; return clone(bucket('submissions', exId)).sort((a, b) => a.createdAt - b.createdAt); }
export async function deleteSubmission(exId, id) { store.submissions[exId] = bucket('submissions', exId).filter((s) => s.id !== id); }
export async function listCommentsWithAuthors(exId) { await ready; return clone(bucket('comments', exId)).sort((a, b) => b.createdAt - a.createdAt); }
export async function listGuestbookWithAuthors(exId) { await ready; return clone(bucket('guestbook', exId)).sort((a, b) => b.createdAt - a.createdAt); }
export async function deleteComment(exId, id) { store.comments[exId] = bucket('comments', exId).filter((c) => c.id !== id); emit(); }
export async function deleteGuestbook(exId, id) { store.guestbook[exId] = bucket('guestbook', exId).filter((c) => c.id !== id); emit(); }
