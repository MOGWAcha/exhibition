// 학생 화면: 입장 · 전시 감상 · 작품 창 · 코멘트 · 우리들의 한 마디 · 채점표
import { api, IS_DEMO } from './api.js';
import { h, $, fmtTime, toast, openLayer, closeLayer, store, isValidStudentId, onlyDigits } from './util.js';
import { hasBadWord } from './filter.js';
import { createScoresheet } from './scoresheet.js';
import { openZoom, currentZoom } from './zoom.js';

const exId = new URLSearchParams(location.search).get('ex') || (IS_DEMO ? 'demo' : '');
const ENTRY_KEY = `dsk:entry:${exId}`;
const state = { ex: null, works: [], comments: [], guestbook: [], openIndex: -1, entry: store.get(ENTRY_KEY), worksLoaded: false };
let unsubs = [];
let sheet = null;

if (IS_DEMO) $('#demoBanner').hidden = false;

if (!exId) {
  showMessage('🔗', '전시 주소가 올바르지 않아요', '선생님이 알려준 링크(또는 QR코드)로 다시 들어와 주세요.');
} else {
  api.watchExhibition(exId, onExhibition, (e) => {
    console.error(e);
    showMessage('⚠️', '전시 정보를 불러오지 못했어요', '인터넷 연결을 확인하고 새로고침해 주세요.');
  });
}

/* ---------------- 전시 열림/닫힘 ---------------- */
function onExhibition(ex) {
  state.ex = ex;
  if (!ex) {
    stopLive(); hideGate();
    $('#exTitle').textContent = '탐구 결과물 전시회';
    return showMessage('🔍', '전시를 찾을 수 없어요', '링크가 맞는지 선생님께 확인해 주세요.');
  }
  $('#exClass').textContent = ex.className || ' ';
  $('#exTitle').textContent = ex.title || '탐구 결과물 전시회';
  $('#gateClass').textContent = ex.className || '';
  $('#gateTitle').textContent = ex.title || '탐구 결과물 전시회';
  document.title = [ex.title, ex.className].filter(Boolean).join(' · ');

  if (!ex.isOpen) {
    stopLive(); hideGate();
    if (state.openIndex >= 0) closeLayer();
    $('#sheet').hidden = true;
    return showMessage('🔒', '지금은 전시가 닫혀 있어요', '선생님이 전시를 열면 이 화면이 자동으로 바뀌어요.');
  }
  $('#message').hidden = true;
  $('#content').hidden = false;
  startLive();
}

function showMessage(icon, title, text) {
  $('#content').hidden = true;
  const m = $('#message');
  m.replaceChildren(h('div', { class: 'message-icon' }, icon), h('h2', {}, title), h('p', {}, text));
  m.hidden = false;
}

function startLive() {
  if (unsubs.length) return;
  if (!sheet) {
    sheet = createScoresheet({
      el: $('#sheet'), exId,
      getEntry: () => state.entry,
      submit: (data) => api.submitScoresheet(exId, data),
      onOpenWork: openWorkFromSheet,
      onDone: renderHeroWho,
    });
  }
  const onErr = (e) => console.warn('실시간 연결 오류(전시가 닫히는 중일 수 있어요):', e);
  unsubs.push(api.watchWorks(exId, (works) => {
    state.works = works;
    state.worksLoaded = true;
    renderGallery();
    renderGateOptions();
    sheet.setWorks(works);
    if (!state.entry) showGate(); else { $('#sheet').hidden = false; renderHeroWho(); }
    if (state.openIndex >= 0) {
      if (state.openIndex >= works.length) closeLayer(); else renderModal();
    }
  }, onErr));
  unsubs.push(api.watchComments(exId, (list) => {
    state.comments = list;
    updateCommentCounts();
    if (state.openIndex >= 0) renderModalComments();
  }, onErr));
  unsubs.push(api.watchGuestbook(exId, (list) => { state.guestbook = list; renderGuestbook(); }, onErr));
}

function stopLive() {
  unsubs.forEach((u) => u && u());
  unsubs = [];
}

/* ---------------- 입장 화면 ---------------- */
const gateId = $('#gateId');
const gateOwn = $('#gateOwn');
const gateError = $('#gateError');

// 학번 칸에는 숫자만: 한글·영문·기호를 치면 바로 지우고 안내해요.
function sanitizeId() {
  const clean = onlyDigits(gateId.value).slice(0, 5);
  if (clean !== gateId.value) {
    gateId.value = clean;
    gateError.textContent = '학번은 숫자만 입력할 수 있어요. (예: 1학년 1반 40번 → 10140)';
  } else if (gateError.textContent.startsWith('학번은 숫자만')) {
    gateError.textContent = '';
  }
}
gateId.addEventListener('beforeinput', (e) => {
  if (e.data && /\D/.test(e.data) && !e.isComposing && e.inputType === 'insertText') {
    e.preventDefault();
    gateError.textContent = '학번은 숫자만 입력할 수 있어요. (예: 1학년 1반 40번 → 10140)';
  }
});
gateId.addEventListener('input', (e) => { if (!e.isComposing) sanitizeId(); });
gateId.addEventListener('compositionend', sanitizeId);
gateId.addEventListener('blur', sanitizeId);

function renderGateOptions() {
  const current = gateOwn.value || state.entry?.ownWorkId || '';
  gateOwn.replaceChildren(
    h('option', { value: '' }, '본인 작품 선택'),
    ...state.works.map((w) => h('option', { value: w.id }, `${w.number}번 · ${w.title || ''}`)),
    h('option', { value: 'none' }, '해당 없음 (이 전시에 내 작품이 없어요)'));
  gateOwn.value = [...gateOwn.options].some((o) => o.value === current) ? current : '';
  gateOwn.classList.toggle('empty-choice', !gateOwn.value);
}
gateOwn.addEventListener('change', () => gateOwn.classList.toggle('empty-choice', !gateOwn.value));

function showGate() {
  if (state.entry) {
    gateId.value = state.entry.studentId || '';
    gateOwn.value = state.entry.ownWorkId || '';
    gateOwn.classList.toggle('empty-choice', !gateOwn.value);
  }
  gateError.textContent = '';
  $('#gate').hidden = false;
  $('#sheet').hidden = true;
  document.body.classList.add('noscroll');
}
function hideGate() {
  $('#gate').hidden = true;
  document.body.classList.remove('noscroll');
}

$('#gateForm').addEventListener('submit', (e) => {
  e.preventDefault();
  sanitizeId();
  const studentId = gateId.value;
  const ownWorkId = gateOwn.value;
  if (!studentId) { gateError.textContent = '학번을 입력해 주세요.'; gateId.focus(); return; }
  if (!isValidStudentId(studentId)) {
    gateError.textContent = '학번을 다시 확인해 주세요. 10101 ~ 11240 사이의 숫자 5자리예요. (예: 1학년 1반 40번 → 10140)';
    gateId.focus(); return;
  }
  if (!ownWorkId) { gateError.textContent = '본인 작품을 선택해 주세요. 없으면 맨 아래 "해당 없음"을 골라요.'; gateOwn.focus(); return; }
  state.entry = { studentId, ownWorkId };
  store.set(ENTRY_KEY, state.entry);
  store.set('dsk:studentId', studentId);
  hideGate();
  $('#sheet').hidden = false;
  sheet.refresh();
  renderGallery();
  renderHeroWho();
  toast(`${studentId} 학생, 환영해요! 👋`);
});

function renderHeroWho() {
  const el = $('#heroWho');
  if (!state.entry) { el.hidden = true; return; }
  const own = state.works.find((w) => w.id === state.entry.ownWorkId);
  el.replaceChildren(
    h('span', {}, `학번 ${state.entry.studentId} · 본인 작품 ${own ? `${own.number}번` : '없음'}`),
    sheet && !sheet.isDone() ? h('button', { class: 'linklike', type: 'button', onclick: showGate }, '입장 정보 바꾸기') : null);
  el.hidden = false;
}

/* ---------------- 작품 목록 ---------------- */
function renderGallery() {
  const g = $('#gallery');
  if (!state.works.length) {
    g.replaceChildren(h('p', { class: 'empty' }, '아직 전시된 작품이 없어요.'));
    return;
  }
  g.replaceChildren(...state.works.map((w, i) => h('button', { class: 'card', type: 'button', onclick: () => openWork(i) },
    h('div', { class: 'card-img' },
      h('img', { src: w.thumbUrl, alt: '', loading: 'lazy', decoding: 'async' }),
      h('span', { class: 'badge' }, w.number),
      w.id === state.entry?.ownWorkId ? h('span', { class: 'mine' }, '내 작품') : null),
    h('div', { class: 'card-body' },
      h('strong', { class: 'card-title' }, w.title || '제목 없음'),
      h('span', { class: 'card-meta', 'data-count-for': w.id }, '')))));
  updateCommentCounts();
}

function updateCommentCounts() {
  const counts = {};
  state.comments.forEach((c) => { counts[c.workId] = (counts[c.workId] || 0) + 1; });
  document.querySelectorAll('[data-count-for]').forEach((el) => {
    const n = counts[el.dataset.countFor] || 0;
    el.textContent = n ? `💬 ${n}` : '';
  });
}

/* ---------------- 작품 창 ---------------- */
const modal = $('#workModal');
const modalCard = modal.querySelector('.modal-card');
modal.querySelector('.modal-backdrop').addEventListener('click', () => closeLayer());
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && state.openIndex >= 0 && !document.querySelector('.pswp') && !document.querySelector('dialog[open]')) closeLayer();
});

// 채점표에서 작품 번호를 누르면: 확대 화면이 열려 있으면 그 작품으로 넘기고, 아니면 작품 창을 열어요.
function openWorkFromSheet(id) {
  const i = state.works.findIndex((w) => w.id === id);
  const z = currentZoom();
  if (z) { z.goTo(i); return; }
  openWork(i);
}

function openWork(i) {
  if (i < 0 || i >= state.works.length) return;
  const wasOpen = state.openIndex >= 0;
  state.openIndex = i;
  renderModal();
  if (!wasOpen) {
    modal.hidden = false;
    document.body.classList.add('noscroll');
    openLayer(hideModal);
  }
  modalCard.scrollTop = 0;
}

function hideModal() {
  modal.hidden = true;
  state.openIndex = -1;
  document.body.classList.remove('noscroll');
}

function renderModal() {
  const i = state.openIndex;
  const w = state.works[i];
  const n = state.works.length;
  modalCard.replaceChildren(
    h('div', { class: 'modal-top' },
      h('button', { class: 'btn ghost small', type: 'button', disabled: i === 0, onclick: () => openWork(i - 1) }, '◀ 이전'),
      h('span', { class: 'modal-count' }, `${i + 1} / ${n}`),
      h('button', { class: 'btn ghost small', type: 'button', disabled: i === n - 1, onclick: () => openWork(i + 1) }, '다음 ▶'),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': '닫기', onclick: () => closeLayer() }, '✕')),
    h('button', { class: 'modal-img', type: 'button', onclick: () => openZoom(state.works, i), 'aria-label': '사진 크게 보기' },
      h('img', { src: w.thumbUrl, alt: w.title || '' }),
      h('span', { class: 'zoom-hint' }, '🔍 눌러서 크게 · 확대해서 보기')),
    h('div', { class: 'modal-info' },
      h('p', { class: 'eyebrow' }, `${w.number}번 작품`, w.id === state.entry?.ownWorkId ? ' · 내 작품' : ''),
      h('h2', {}, w.title || '제목 없음'),
      w.description ? h('p', { class: 'desc' }, w.description) : null),
    h('section', { class: 'comments' },
      h('h3', {}, '작품 코멘트 ', h('span', { class: 'muted', id: 'cmtCount' })),
      commentForm(w),
      h('div', { id: 'cmtList', class: 'cmt-list' })));
  renderModalComments();
}

function renderModalComments() {
  const w = state.works[state.openIndex];
  const list = $('#cmtList');
  if (!w || !list) return;
  const mine = state.comments.filter((c) => c.workId === w.id);
  $('#cmtCount').textContent = mine.length ? `${mine.length}` : '';
  list.replaceChildren(...(mine.length
    ? mine.map((c) => h('div', { class: 'cmt' }, h('p', {}, c.text), h('time', {}, fmtTime(c.createdAt))))
    : [h('p', { class: 'empty small' }, '첫 번째 코멘트를 남겨 보세요!')]));
}

function commentForm(w) {
  const ta = h('textarea', { maxlength: 200, rows: 2, placeholder: '이 작품에 대한 생각을 남겨주세요 (익명)' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, '등록');
  return h('form', {
    class: 'note-form',
    onsubmit: async (e) => {
      e.preventDefault();
      if (await postText({ ta, btn, send: (text, studentId) => api.addComment(exId, w.id, text, studentId) })) ta.value = '';
    },
  }, ta, h('div', { class: 'form-row' }, h('span', { class: 'small muted grow' }, '친구들에게는 익명으로 보여요'), btn));
}

/* ---------------- 글 남기기 (코멘트·쪽지 공통) ---------------- */
let lastPost = 0;
async function postText({ ta, btn, send }) {
  const text = ta.value.trim();
  if (!state.entry) { showGate(); return false; }
  if (!text) { toast('내용을 입력해 주세요'); ta.focus(); return false; }
  if (hasBadWord(text)) { toast('바르고 고운 말로 다시 써 주세요 🙂'); return false; }
  const wait = 10 - (Date.now() - lastPost) / 1000;
  if (wait > 0) { toast(`${Math.ceil(wait)}초 뒤에 다시 남길 수 있어요`); return false; }
  btn.disabled = true;
  try {
    await send(text, state.entry.studentId);
    lastPost = Date.now();
    toast('등록했어요 ✓');
    return true;
  } catch (e) {
    console.error(e);
    toast('등록하지 못했어요. 인터넷 연결을 확인하거나, 전시가 닫혔는지 확인해 주세요.');
    return false;
  } finally {
    btn.disabled = false;
  }
}

/* ---------------- 우리들의 한 마디 ---------------- */
$('#gbForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const ta = $('#gbText');
  if (await postText({ ta, btn: e.submitter || $('#gbForm button'), send: (text, studentId) => api.addGuestbook(exId, text, studentId) })) ta.value = '';
});

function renderGuestbook() {
  const list = $('#gbList');
  if (!state.guestbook.length) {
    list.replaceChildren(h('p', { class: 'empty small' }, '아직 쪽지가 없어요. 첫 쪽지를 남겨 보세요!'));
    return;
  }
  list.replaceChildren(...state.guestbook.map((g, i) => h('div', { class: `note c${i % 5}` },
    h('p', {}, g.text), h('time', {}, fmtTime(g.createdAt)))));
}
