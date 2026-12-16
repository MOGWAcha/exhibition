// 여러 화면에서 함께 쓰는 작은 도구들

// 요소 만들기 도우미. 사용자 글은 항상 '글자'로만 넣어서 해킹(XSS)을 막아요.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

export const $ = (sel, root = document) => root.querySelector(sel);

const pad = (n) => String(n).padStart(2, '0');
export function fmtTime(d) {
  if (!(d instanceof Date)) return '';
  return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function fmtDateTime(d) {
  if (!(d instanceof Date)) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// 화면 아래에 잠깐 뜨는 알림
let toastTimer;
export function toast(msg, ms = 2800) {
  let el = document.getElementById('toast');
  if (!el) { el = h('div', { id: 'toast', class: 'toast', role: 'status' }); document.body.append(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// '정말 할까요?' 확인 창
export function confirmDialog({ title, message, ok = '확인', cancel = '취소', danger = false }) {
  return new Promise((resolve) => {
    const dlg = h('dialog', { class: 'dlg' },
      h('form', { method: 'dialog' },
        h('h3', {}, title),
        message ? h('div', { class: 'dlg-msg' }, message) : null,
        h('div', { class: 'dlg-actions' },
          cancel ? h('button', { value: 'cancel', class: 'btn ghost' }, cancel) : null,
          h('button', { value: 'ok', class: `btn ${danger ? 'danger' : 'primary'}` }, ok))));
    dlg.addEventListener('close', () => { resolve(dlg.returnValue === 'ok'); dlg.remove(); });
    document.body.append(dlg);
    dlg.showModal();
  });
}

// 휴대폰 '뒤로 가기' 버튼으로 창(작품 보기, 확대)을 닫을 수 있게 해 줘요.
const layers = [];
export function openLayer(close) {
  layers.push(close);
  history.pushState({ layer: layers.length }, '');
}
export function closeLayer() {
  if (layers.length) history.back();
}
window.addEventListener('popstate', () => {
  const close = layers.pop();
  if (close) close();
});

// 기기에 저장(새로고침해도 남아 있음)
export const store = {
  get(key, fallback = null) {
    try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
  },
};
export const getStudentId = () => store.get('dsk:studentId', '');
export const setStudentId = (v) => store.set('dsk:studentId', v);

// 학번 규칙: 1학년(1) + 반 01~12 + 번호 01~40  → 10101 ~ 11240
// 다른 학년도 받으려면 맨 앞 '1'을 '[1-3]'으로 바꾸면 돼요.
const STUDENT_ID_RULE = /^1(0[1-9]|1[0-2])(0[1-9]|[1-3][0-9]|40)$/;
export const isValidStudentId = (v) => STUDENT_ID_RULE.test(String(v));
export const onlyDigits = (v) => String(v).replace(/\D/g, '');
