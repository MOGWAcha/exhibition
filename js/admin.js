// 교사 화면: 로그인 · 전시 만들기/열기/닫기 · 작품 업로드/관리 · 결과 보기 · 엑셀 · 코멘트 관리
import { api, IS_DEMO } from './api.js';
import { h, $, toast, confirmDialog, fmtTime, fmtDateTime } from './util.js';
import { processImage } from './image-utils.js';
import { aggregate, round2 } from './aggregate.js';
import { CRITERIA } from './rubric.js';

const S = {
  user: null, exhibitions: [], currentId: null, tab: 'works', sort: 'number',
  works: [], submissions: [], comments: [], guestbook: [], uploading: false,
};
const current = () => S.exhibitions.find((e) => e.id === S.currentId);

if (IS_DEMO) $('#demoBanner').hidden = false;
$('#loginBtn').addEventListener('click', async () => {
  try { await api.signIn(); } catch (e) { if (e.code !== 'auth/popup-closed-by-user') toast(`로그인 실패: ${e.code || e.message}`); }
});
$('#denyLogout').addEventListener('click', () => api.signOutUser());

window.addEventListener('beforeunload', (e) => { if (S.uploading) { e.preventDefault(); e.returnValue = ''; } });

/* ---------------- 로그인 ---------------- */
api.onAuthChange(async (user) => {
  S.user = user;
  renderUser();
  if (!user) return show('loginView');
  // 교사인지는 보안 규칙이 판단해요: 전시 목록을 읽을 수 있으면 교사예요.
  try {
    S.exhibitions = await api.listExhibitions();
  } catch (e) {
    console.error(e);
    const denied = e && (e.code === 'permission-denied' || /permission/i.test(e.message));
    $('#denyText').textContent = denied
      ? `${user.email} 계정은 교사로 등록되어 있지 않아요. Firebase 콘솔의 보안 규칙(Firestore·Storage)에 이 이메일을 넣고 '게시'했는지 확인해 주세요.`
      : `Firebase에 연결하지 못했어요 (${e.code || e.message}). Firestore 데이터베이스를 만들었는지 확인해 주세요.`;
    return show('denyView');
  }
  show('dashView');
  renderExList();
});

function show(id) {
  for (const v of ['loginView', 'denyView', 'dashView']) $(`#${v}`).hidden = v !== id;
}

function renderUser() {
  $('#userBox').replaceChildren(...(S.user ? [
    h('span', {}, S.user.name || S.user.email),
    h('button', { class: 'btn small', type: 'button', onclick: () => api.signOutUser() }, '로그아웃'),
  ] : []));
}

/* ---------------- 전시 목록 ---------------- */
async function loadExhibitions() {
  try {
    S.exhibitions = await api.listExhibitions();
  } catch (e) {
    console.error(e);
    toast('전시 목록을 불러오지 못했어요. 인터넷 연결과 보안 규칙을 확인해 주세요.', 6000);
  }
  renderExList();
  if (S.currentId && current()) renderDetail();
}

function renderExList() {
  const list = $('#exList');
  if (!S.exhibitions.length) { list.replaceChildren(h('li', { class: 'empty small' }, '아직 전시가 없어요.')); return; }
  list.replaceChildren(...S.exhibitions.map((ex) => h('li', {},
    h('button', { type: 'button', class: `ex-item ${ex.id === S.currentId ? 'active' : ''}`, onclick: () => selectExhibition(ex.id) },
      h('span', { class: 'row' }, h('b', {}, ex.className || '(반 이름 없음)'), statusPill(ex.isOpen)),
      h('span', { class: 't' }, ex.title || '')))));
}

const statusPill = (open) => h('span', { class: `pill ${open ? 'open' : 'closed'}` }, open ? '● 열림' : '닫힘');

$('#newExForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const className = $('#newClass').value.trim();
  const title = $('#newTitle').value.trim();
  if (!className || !title) return;
  const btn = e.submitter; if (btn) btn.disabled = true;
  try {
    const id = await api.createExhibition({ className, title });
    $('#newClass').value = '';
    toast('전시를 만들었어요. 이제 사진을 올려 주세요!');
    S.currentId = id; S.tab = 'works';
    await loadExhibitions();
    await selectExhibition(id);
  } catch (err) {
    console.error(err); toast(`만들지 못했어요: ${err.code || err.message}`);
  } finally { if (btn) btn.disabled = false; }
});

async function selectExhibition(id) {
  if (S.uploading && id !== S.currentId) { toast('사진을 올리는 중이에요. 끝난 뒤에 바꿔 주세요.'); return; }
  S.currentId = id;
  renderExList();
  $('#detail').replaceChildren(h('div', { class: 'panel empty' }, '불러오는 중…'));
  await loadData();
  renderDetail();
}

async function loadData() {
  const id = S.currentId;
  try {
    const [works, submissions, comments, guestbook] = await Promise.all([
      api.listWorks(id), api.listSubmissions(id), api.listCommentsWithAuthors(id), api.listGuestbookWithAuthors(id),
    ]);
    if (id !== S.currentId) return;
    Object.assign(S, { works, submissions, comments, guestbook });
  } catch (e) {
    console.error(e); toast(`자료를 불러오지 못했어요: ${e.code || e.message}`, 5000);
  }
}

/* ---------------- 전시 상세 ---------------- */
function studentLink(id) {
  return new URL(`index.html?ex=${encodeURIComponent(id)}`, location.href).href;
}

function makeQR(el, text, size) {
  el.replaceChildren();
  if (window.QRCode) new window.QRCode(el, { text, width: size, height: size, correctLevel: window.QRCode.CorrectLevel.M });
  else el.append(h('span', { class: 'small muted' }, 'QR을 만들지 못했어요'));
}

function renderDetail() {
  const ex = current();
  if (!ex) { $('#detail').replaceChildren(h('div', { class: 'panel empty' }, '왼쪽 목록에서 전시를 골라 주세요.')); return; }
  const link = studentLink(ex.id);
  const qrBox = h('div', { class: 'qr', title: '학생용 QR코드' });
  makeQR(qrBox, link, 280);

  const head = h('div', { class: 'detail-head' },
    h('div', { class: 'grow' }, h('p', { class: 'eyebrow' }, ex.className), h('h2', {}, ex.title)),
    h('button', { class: 'btn small', type: 'button', onclick: renameExhibition }, '✏️ 이름 바꾸기'));

  const share = h('div', { class: 'panel share' },
    h('div', {},
      h('div', { class: 'status-line' },
        h('button', { class: `btn big ${ex.isOpen ? 'danger' : 'primary'}`, type: 'button', onclick: toggleOpen }, ex.isOpen ? '🔒 전시 닫기' : '🔓 전시 열기'),
        h('span', {}, statusPill(ex.isOpen), ' ', h('span', { class: 'small muted' }, ex.isOpen ? '학생들이 지금 감상하고 제출할 수 있어요.' : '닫혀 있는 동안 학생은 작품을 볼 수도, 제출할 수도 없어요.'))),
      h('label', { class: 'lbl' }, '학생용 주소 (이 반 학생들에게만 알려 주세요)'),
      h('div', { class: 'form-row link-row' },
        h('input', { readonly: true, value: link, onclick: (e) => e.target.select() }),
        h('button', { class: 'btn', type: 'button', onclick: () => copy(link) }, '복사'),
        h('a', { class: 'btn ghost', href: link, target: '_blank', rel: 'noopener' }, '학생 화면 열기'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => showBigQR(ex, link) }, '📺 QR 크게 띄우기')),
      IS_DEMO ? h('p', { class: 'small muted', style: 'margin-top:6px' }, '※ 데모 모드에서는 "1학년 3반" 전시만 학생 화면에서 볼 수 있어요.') : null),
    qrBox);

  const tabs = h('div', { class: 'tabs', role: 'tablist' },
    tabBtn('works', `🖼 작품 관리 (${S.works.length})`),
    tabBtn('results', `📊 제출 결과 (${S.submissions.length})`),
    tabBtn('comments', `💬 코멘트·쪽지 (${S.comments.length + S.guestbook.length})`),
    tabBtn('settings', '⚙️ 전시 삭제'));
  const body = h('div', { class: 'tab-body', id: 'tabBody' });

  $('#detail').replaceChildren(head, share, tabs, body);
  renderTab();
}

function tabBtn(key, text) {
  return h('button', { type: 'button', role: 'tab', class: `tab ${S.tab === key ? 'active' : ''}`, 'aria-selected': String(S.tab === key), onclick: () => { S.tab = key; renderDetail(); } }, text);
}

function renderTab() {
  const box = $('#tabBody');
  if (!box) return;
  if (S.tab === 'works') renderWorksTab(box);
  else if (S.tab === 'results') renderResultsTab(box);
  else if (S.tab === 'comments') renderCommentsTab(box);
  else renderSettingsTab(box);
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('주소를 복사했어요'); } catch { toast('복사하지 못했어요. 주소를 직접 선택해 복사해 주세요.'); }
}

function showBigQR(ex, link) {
  const qr = h('div', { class: 'qr-big' });
  const close = () => { overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const overlay = h('div', { class: 'bigqr', onclick: close },
    h('p', { class: 'eyebrow' }, ex.className), h('h2', {}, ex.title), qr,
    h('p', { class: 'url' }, link), h('p', { class: 'small muted' }, '화면을 누르면 닫혀요'));
  makeQR(qr, link, 800);
  document.body.append(overlay);
  document.addEventListener('keydown', onKey);
}

async function toggleOpen() {
  const ex = current();
  const opening = !ex.isOpen;
  if (opening && !S.works.length) {
    const go = await confirmDialog({ title: '아직 작품이 없어요', message: '작품 없이 전시를 열까요?', ok: '그래도 열기' });
    if (!go) return;
  }
  if (!opening) {
    const go = await confirmDialog({ title: '전시를 닫을까요?', message: '학생 화면이 바로 닫히고, 채점표 제출과 코멘트 작성이 막혀요. 언제든 다시 열 수 있어요.', ok: '닫기', danger: true });
    if (!go) return;
  }
  try {
    await api.updateExhibition(ex.id, { isOpen: opening });
    ex.isOpen = opening;
    toast(opening ? '전시를 열었어요. 학생들에게 주소나 QR을 알려 주세요!' : '전시를 닫았어요');
    renderExList(); renderDetail();
  } catch (e) { console.error(e); toast(`바꾸지 못했어요: ${e.code || e.message}`); }
}

async function renameExhibition() {
  const ex = current();
  const className = prompt('반 이름', ex.className);
  if (className == null) return;
  const title = prompt('전시 제목', ex.title);
  if (title == null) return;
  if (!className.trim() || !title.trim()) return toast('비워 둘 수 없어요');
  try {
    await api.updateExhibition(ex.id, { className: className.trim().slice(0, 30), title: title.trim().slice(0, 60) });
    Object.assign(ex, { className: className.trim().slice(0, 30), title: title.trim().slice(0, 60) });
    renderExList(); renderDetail(); toast('바꿨어요');
  } catch (e) { toast(`바꾸지 못했어요: ${e.code || e.message}`); }
}

/* ---------------- 탭 1: 작품 관리 ---------------- */
function renderWorksTab(box) {
  const input = h('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp,.heic,.heif', hidden: true });
  input.addEventListener('change', () => { handleFiles([...input.files]); input.value = ''; });
  const drop = h('label', { class: 'dropzone' }, input,
    h('strong', {}, '📤 작품 사진 올리기'),
    h('span', {}, '여기에 사진을 끌어다 놓거나, 눌러서 고르세요. 여러 장을 한 번에 올릴 수 있어요.'),
    h('span', { class: 'small muted' }, '고화질(긴 변 최대 4000px)과 미리보기용 사진을 자동으로 만들어요. 파일 이름이 작품 제목이 돼요(나중에 고칠 수 있어요).'));
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); handleFiles([...e.dataTransfer.files]); });

  box.replaceChildren(
    drop,
    h('div', { id: 'uploadQueue', class: 'queue' }),
    h('div', { class: 'toolbar' },
      h('span', { class: 'grow small muted' }, `현재 ${S.works.length}점 · 20점 이내를 권장해요. 학생 화면에는 번호 순서대로 보여요.`)),
    h('div', { id: 'workList', class: 'work-list' }));
  renderWorkList();
}

function renderWorkList() {
  const list = $('#workList');
  if (!list) return;
  if (!S.works.length) { list.replaceChildren(h('p', { class: 'empty' }, '아직 올린 작품이 없어요. 위에서 사진을 올려 주세요.')); return; }
  list.replaceChildren(...S.works.map((w, i) => workRow(w, i)));
}

function workRow(w, idx) {
  const num = h('input', { type: 'number', min: 1, max: 99, value: w.number });
  const title = h('input', { type: 'text', value: w.title || '', maxlength: 60, placeholder: '작품 제목' });
  const desc = h('textarea', { rows: 3, maxlength: 1000, placeholder: '작품 설명 (탐구 내용, 모둠원 등 · 학생 화면에 보여요)' }, w.description || '');
  const save = h('button', { class: 'btn primary small', type: 'button', disabled: true }, '저장');
  [num, title, desc].forEach((el) => el.addEventListener('input', () => { save.disabled = false; save.textContent = '저장 ●'; }));
  save.addEventListener('click', async () => {
    save.disabled = true;
    try {
      await api.updateWork(S.currentId, w.id, { number: parseInt(num.value, 10) || w.number, title: title.value.trim(), description: desc.value.trim() });
      toast('저장했어요');
      await reloadWorks();
    } catch (e) { console.error(e); toast(`저장하지 못했어요: ${e.code || e.message}`); save.disabled = false; }
  });
  return h('div', { class: 'work-row' },
    h('a', { class: 'wthumb', href: w.imageUrl, target: '_blank', rel: 'noopener', title: '고화질 원본 보기' }, h('img', { src: w.thumbUrl, alt: '', loading: 'lazy' })),
    h('div', { class: 'wfields' },
      h('div', { class: 'form-row' }, h('label', { class: 'numlabel' }, '번호', num), h('div', { class: 'grow' }, title)),
      desc,
      h('span', { class: 'small muted' }, `${w.width}×${w.height}px`)),
    h('div', { class: 'wactions' },
      save,
      h('button', { class: 'btn ghost small', type: 'button', title: '앞으로', disabled: idx === 0, onclick: () => moveWork(idx, -1) }, '▲'),
      h('button', { class: 'btn ghost small', type: 'button', title: '뒤로', disabled: idx === S.works.length - 1, onclick: () => moveWork(idx, 1) }, '▼'),
      h('button', { class: 'btn danger-ghost small', type: 'button', onclick: () => removeWork(w) }, '삭제')));
}

async function reloadWorks() {
  S.works = await api.listWorks(S.currentId);
  renderWorkList();
  const t = document.querySelector('.tab');
  if (t) t.textContent = `🖼 작품 관리 (${S.works.length})`;
}

async function moveWork(idx, dir) {
  const a = S.works[idx], b = S.works[idx + dir];
  if (!a || !b) return;
  try {
    let na = b.number, nb = a.number;
    if (na === nb) { na = a.number + dir; }
    await Promise.all([api.updateWork(S.currentId, a.id, { number: na }), api.updateWork(S.currentId, b.id, { number: nb })]);
    await reloadWorks();
  } catch (e) { toast(`순서를 바꾸지 못했어요: ${e.code || e.message}`); }
}

async function removeWork(w) {
  const ok = await confirmDialog({
    title: `${w.number}번 작품을 삭제할까요?`, message: `"${w.title || ''}" 사진이 완전히 지워져요. 되돌릴 수 없어요.`, ok: '삭제', danger: true,
  });
  if (!ok) return;
  try { await api.deleteWork(S.currentId, w); toast('삭제했어요'); await reloadWorks(); } catch (e) { toast(`삭제하지 못했어요: ${e.code || e.message}`); }
}

async function handleFiles(files) {
  files = files.filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
  if (!files.length) return toast('사진 파일만 올릴 수 있어요');
  if (S.uploading) return toast('앞의 사진을 올리는 중이에요. 잠시만 기다려 주세요.');
  if (S.works.length + files.length > 30) {
    const go = await confirmDialog({ title: '작품이 많아요', message: `올리면 ${S.works.length + files.length}점이 돼요. 학생들이 채점하기 힘들 수 있어요. 계속할까요?`, ok: '계속' });
    if (!go) return;
  }
  S.uploading = true;
  const exId = S.currentId;
  let next = Math.max(0, ...S.works.map((w) => w.number || 0)) + 1;
  let okCount = 0;
  for (const f of files) {
    const bar = h('progress', { max: 1, value: 0 });
    const status = h('span', { class: 'small' }, '기다리는 중');
    const item = h('div', { class: 'queue-item' }, h('span', { class: 'qname' }, f.name), bar, status);
    $('#uploadQueue')?.append(item);
    try {
      status.textContent = '사진 변환 중…';
      const processed = await processImage(f);
      status.textContent = '올리는 중…';
      await api.uploadWork(exId, processed, { number: next, title: f.name.replace(/\.[^.]+$/, '').slice(0, 60), description: '' }, (v) => { bar.value = v; });
      next++; okCount++;
      bar.value = 1; status.textContent = '완료 ✓'; item.classList.add('done');
    } catch (e) {
      console.error(e);
      status.textContent = e.message === 'HEIC' ? '아이폰 HEIC 사진은 JPG로 바꿔서 올려 주세요' : `실패: ${e.code || e.message}`;
      item.classList.add('fail');
    }
  }
  S.uploading = false;
  if (S.currentId === exId) await reloadWorks();
  toast(`${okCount}장을 올렸어요${okCount < files.length ? ` (실패 ${files.length - okCount}장)` : ''}`);
}

/* ---------------- 탭 2: 제출 결과 ---------------- */
function renderResultsTab(box) {
  const agg = aggregate(S.works, S.submissions);
  const sorters = {
    number: (a, b) => a.work.number - b.work.number,
    total: (a, b) => (b.total ?? -1) - (a.total ?? -1),
    vote: (a, b) => b.votePoints - a.votePoints || (b.total ?? -1) - (a.total ?? -1),
  };
  agg.sort(sorters[S.sort] || sorters.number);

  const sortSel = h('select', { style: 'width:auto' },
    h('option', { value: 'number' }, '번호순'), h('option', { value: 'total' }, '루브릭 합계 높은 순'), h('option', { value: 'vote' }, '투표 점수 높은 순'));
  sortSel.value = S.sort;
  sortSel.addEventListener('change', () => { S.sort = sortSel.value; renderTab(); });

  const ids = S.submissions.map((s) => s.studentId);
  const dupSet = new Set(ids.filter((id, i) => ids.indexOf(id) !== i));
  const uniq = new Set(ids).size;
  const byId = new Map(S.works.map((w) => [w.id, w]));
  const wnum = (id) => (byId.get(id) ? `${byId.get(id).number}번` : '');

  box.replaceChildren(
    h('div', { class: 'toolbar' },
      h('div', { class: 'stats grow' },
        stat(S.submissions.length, '제출된 채점표'), stat(uniq, '제출한 학생(학번 기준)'), stat(S.works.length, '작품 수')),
      h('button', { class: 'btn', type: 'button', onclick: refresh }, '🔄 새로고침'),
      h('button', { class: 'btn primary', type: 'button', onclick: downloadExcel }, '⬇️ 엑셀 다운로드')),

    h('div', { class: 'toolbar' }, h('h3', { class: 'sub grow' }, '작품별 집계'), h('span', { class: 'small muted' }, '정렬'), sortSel),
    h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
      h('thead', {}, h('tr', {},
        h('th', {}, '번호'), h('th', {}, '제목'),
        ...CRITERIA.map((c, i) => h('th', { class: 'num', title: c.text }, `${i + 1}.${c.short}`)),
        h('th', { class: 'num' }, '합계(25)'), h('th', { class: 'num' }, '🥇'), h('th', { class: 'num' }, '🥈'), h('th', { class: 'num' }, '🥉'),
        h('th', { class: 'num' }, '투표점수'), h('th', { class: 'num' }, '평가 인원'))),
      h('tbody', {}, agg.map((a) => h('tr', {},
        h('td', {}, a.work.number), h('td', {}, a.work.title || ''),
        ...a.avgs.map((v) => h('td', { class: 'num' }, v == null ? '-' : round2(v).toFixed(2))),
        h('td', { class: 'num' }, h('b', {}, a.total == null ? '-' : round2(a.total).toFixed(2))),
        ...a.votes.map((v) => h('td', { class: 'num' }, v)),
        h('td', { class: 'num' }, h('b', {}, a.votePoints)),
        h('td', { class: 'num' }, a.raters)))))),
    h('p', { class: 'small muted' }, '※ 각 항목은 5점 만점 평균, 합계는 다섯 항목 평균의 합(25점 만점)이에요. 투표 점수는 1등 3점 · 2등 2점 · 3등 1점이에요. 본인 작품은 채점·투표에서 빠져요.'),

    h('h3', { class: 'sub' }, '제출 목록'),
    S.submissions.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
      h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, '학번'), h('th', {}, '제출 시간'), h('th', {}, '본인 작품'),
        h('th', {}, '1등'), h('th', {}, '2등'), h('th', {}, '3등'), h('th', {}, ''))),
      h('tbody', {}, S.submissions.map((s, i) => h('tr', {},
        h('td', {}, i + 1),
        h('td', {}, s.studentId, dupSet.has(s.studentId) ? h('span', { class: 'dup' }, ' 중복') : null),
        h('td', {}, fmtDateTime(s.createdAt)),
        h('td', {}, s.ownWorkId ? wnum(s.ownWorkId) : '해당 없음'),
        ...[0, 1, 2].map((k) => h('td', {}, wnum(s.top3?.[k]))),
        h('td', {}, h('button', { class: 'btn danger-ghost small', type: 'button', onclick: () => removeSubmission(s) }, '삭제'))))))) : h('p', { class: 'empty' }, '아직 제출된 채점표가 없어요.'),
    dupSet.size ? h('p', { class: 'small muted' }, '※ "중복"은 같은 학번으로 두 번 이상 제출된 경우예요. 잘못 낸 것은 삭제할 수 있어요.') : null);
}

const stat = (n, label) => h('div', { class: 'stat' }, h('b', {}, n), h('span', {}, label));

async function refresh() {
  await loadData();
  renderDetail();
  toast('새로 불러왔어요');
}

async function removeSubmission(s) {
  const ok = await confirmDialog({ title: '채점표를 삭제할까요?', message: `학번 ${s.studentId} · ${fmtDateTime(s.createdAt)} 제출분이 지워져요. 되돌릴 수 없어요.`, ok: '삭제', danger: true });
  if (!ok) return;
  try { await api.deleteSubmission(S.currentId, s.id); S.submissions = S.submissions.filter((x) => x.id !== s.id); renderDetail(); toast('삭제했어요'); }
  catch (e) { toast(`삭제하지 못했어요: ${e.code || e.message}`); }
}

async function downloadExcel() {
  try {
    toast('엑셀 파일을 만드는 중…');
    const { exportExcel } = await import('./excel.js');
    await exportExcel({ ex: current(), works: S.works, submissions: S.submissions, comments: S.comments, guestbook: S.guestbook });
  } catch (e) { console.error(e); toast(`엑셀을 만들지 못했어요: ${e.message}`); }
}

/* ---------------- 탭 3: 코멘트·쪽지 ---------------- */
function renderCommentsTab(box) {
  const byId = new Map(S.works.map((w) => [w.id, w]));
  const table = (items, kind) => items.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'data' },
    h('thead', {}, h('tr', {}, kind === 'comment' ? h('th', {}, '작품') : null, h('th', {}, '내용'), h('th', {}, '작성자 학번'), h('th', {}, '시간'), h('th', {}, ''))),
    h('tbody', {}, items.map((c) => h('tr', {},
      kind === 'comment' ? h('td', {}, byId.get(c.workId) ? `${byId.get(c.workId).number}번` : '(삭제됨)') : null,
      h('td', { class: 'wrap' }, c.text), h('td', {}, c.studentId || '-'), h('td', {}, fmtTime(c.createdAt)),
      h('td', {}, h('button', { class: 'btn danger-ghost small', type: 'button', onclick: () => removeText(kind, c) }, '삭제'))))))) : h('p', { class: 'empty' }, '아직 없어요.');

  box.replaceChildren(
    h('div', { class: 'toolbar' }, h('p', { class: 'grow small muted' }, '학생들에게는 익명으로 보이고, 작성자 학번은 선생님만 볼 수 있어요. 부적절한 글은 삭제하면 학생 화면에서도 바로 사라져요.'),
      h('button', { class: 'btn', type: 'button', onclick: refresh }, '🔄 새로고침')),
    h('h3', { class: 'sub' }, `작품 코멘트 (${S.comments.length})`), table(S.comments, 'comment'),
    h('h3', { class: 'sub' }, `우리들의 한 마디 (${S.guestbook.length})`), table(S.guestbook, 'guestbook'));
}

async function removeText(kind, c) {
  const ok = await confirmDialog({ title: '이 글을 삭제할까요?', message: `"${c.text.slice(0, 60)}${c.text.length > 60 ? '…' : ''}"`, ok: '삭제', danger: true });
  if (!ok) return;
  try {
    if (kind === 'comment') { await api.deleteComment(S.currentId, c.id); S.comments = S.comments.filter((x) => x.id !== c.id); }
    else { await api.deleteGuestbook(S.currentId, c.id); S.guestbook = S.guestbook.filter((x) => x.id !== c.id); }
    renderDetail(); toast('삭제했어요');
  } catch (e) { toast(`삭제하지 못했어요: ${e.code || e.message}`); }
}

/* ---------------- 탭 4: 전시 삭제 ---------------- */
function renderSettingsTab(box) {
  const ex = current();
  box.replaceChildren(h('div', { class: 'panel danger-zone' },
    h('h3', { class: 'sub' }, '전시 삭제'),
    h('p', { class: 'small', style: 'margin:6px 0 12px' }, '이 전시의 작품 사진, 채점표, 코멘트, 쪽지가 모두 완전히 지워져요. 꼭 엑셀을 먼저 내려받아 두세요.'),
    h('button', { class: 'btn danger', type: 'button', onclick: async () => {
      const typed = prompt(`정말 삭제하려면 반 이름 "${ex.className}"을(를) 똑같이 입력하세요.`);
      if (typed == null) return;
      if (typed.trim() !== ex.className) return toast('반 이름이 달라서 삭제하지 않았어요');
      try {
        toast('삭제하는 중… 창을 닫지 마세요', 10000);
        await api.deleteExhibition(ex.id);
        S.currentId = null;
        toast('전시를 삭제했어요');
        await loadExhibitions();
        $('#detail').replaceChildren(h('div', { class: 'panel empty' }, '왼쪽 목록에서 전시를 골라 주세요.'));
      } catch (e) { console.error(e); toast(`삭제하지 못했어요: ${e.code || e.message}`); }
    } }, '🗑 이 전시 완전히 삭제')));
}
