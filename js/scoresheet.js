// 채점표: 화면 아래에 접었다 펼 수 있는 창 (작품을 확대해서 보는 중에도 열 수 있어요)
//  - 학번·본인 작품은 '입장 화면'에서 받은 값을 그대로 써요.
//  - 1~5쪽: 루브릭 항목별 표 (세로 = 작품 번호, 가로 = 1~5점)
//  - 6쪽: 1~3등 투표 → 제출
//  - 입력할 때마다 이 기기에 자동 저장 (새로고침·앱 종료에도 남아 있음)
import { CRITERIA, SCALE, VOTE_LABELS } from './rubric.js';
import { h, toast, confirmDialog, store, fmtDateTime, isValidStudentId } from './util.js';

const VOTE_PAGE = CRITERIA.length; // 0~4: 루브릭, 5: 투표
const SCALE_WORDS = { 1: '전혀 아니다', 2: '아니다', 3: '보통', 4: '그렇다', 5: '매우 그렇다' };

export function createScoresheet({ el, exId, getEntry, submit, onOpenWork, onDone }) {
  const DRAFT_KEY = `dsk:draft:${exId}`;
  const DONE_KEY = `dsk:done:${exId}`;

  let works = [];
  const saved = store.get(DRAFT_KEY) || {};
  const draft = {
    scores: saved.scores || {},
    top3: Array.isArray(saved.top3) ? saved.top3 : ['', '', ''],
    page: Number.isInteger(saved.page) ? saved.page : 0,
    savedAt: saved.savedAt || null,
  };
  let done = store.get(DONE_KEY);
  let highlightMissing = false;

  /* ---------- 뼈대 ---------- */
  const handleText = h('span', { class: 'sheet-progress' });
  const handle = h('button', { class: 'sheet-handle', type: 'button', 'aria-expanded': 'false', onclick: toggle },
    h('span', { class: 'sheet-title' }, '📝 채점표'), handleText, h('span', { class: 'chev', 'aria-hidden': 'true' }, '▲'));
  const who = h('p', { class: 'sheet-who' });
  const pager = h('nav', { class: 'pager', 'aria-label': '채점표 쪽 이동' });
  const critBox = h('div', { class: 'crit-wrap' });
  const pageBox = h('div', { class: 'sheet-page' });
  const savedText = h('span', { class: 'saved small muted' });
  const nextBtn = h('button', { class: 'btn primary', type: 'button' });
  const foot = h('div', { class: 'sheet-foot' }, savedText, nextBtn);
  const body = h('div', { class: 'sheet-body' }, who, pager, critBox, pageBox, foot);
  el.replaceChildren(handle, body);

  /* ---------- 상태 계산 ---------- */
  const entry = () => getEntry() || {};
  const ownId = () => (entry().ownWorkId && entry().ownWorkId !== 'none' ? entry().ownWorkId : '');
  const ratable = () => works.filter((w) => w.id !== ownId());
  const scoreOf = (wid, c) => (draft.scores[wid] && draft.scores[wid][c]) || null;
  const missingOnPage = (c) => ratable().filter((w) => !scoreOf(w.id, c));
  const voteNeed = () => Math.min(3, ratable().length);
  const voteDone = () => {
    const ids = ratable().map((w) => w.id);
    const picked = draft.top3.slice(0, voteNeed()).filter((id) => ids.includes(id));
    return picked.length === voteNeed() && new Set(picked).size === voteNeed();
  };
  const pageComplete = (p) => (p === VOTE_PAGE ? voteDone() : works.length > 0 && missingOnPage(p).length === 0);

  /* ---------- 저장 ---------- */
  function save() {
    draft.savedAt = Date.now();
    const ok = store.set(DRAFT_KEY, draft);
    savedText.textContent = ok ? `✓ 자동 저장됨 ${fmtDateTime(new Date(draft.savedAt)).slice(11)}` : '⚠️ 자동 저장 안 됨 (브라우저 설정 확인)';
  }

  /* ---------- 그리기 ---------- */
  function toggle(force) {
    const open = typeof force === 'boolean' ? force : !el.classList.contains('open');
    el.classList.toggle('open', open);
    handle.setAttribute('aria-expanded', String(open));
    document.body.classList.toggle('sheet-open', open);
  }

  function renderWho() {
    const own = works.find((w) => w.id === ownId());
    who.textContent = `학번 ${entry().studentId || '-'} · 본인 작품: ${own ? `${own.number}번` : '해당 없음'}`;
  }

  function goto(p) {
    draft.page = Math.max(0, Math.min(VOTE_PAGE, p));
    save(); renderPager(); renderPage();
    pageBox.scrollTop = 0;
  }

  function renderPager() {
    const btn = (p) => h('button', {
      type: 'button',
      class: `pg ${p === draft.page ? 'current' : ''} ${pageComplete(p) ? 'complete' : ''}`,
      'aria-current': p === draft.page ? 'page' : null,
      title: p === VOTE_PAGE ? '1~3등 투표' : CRITERIA[p].short,
      onclick: () => goto(p),
    }, p === VOTE_PAGE ? '투표' : `Q${p + 1}`); // 쪽 버튼 글자: Q1~Q5, 마지막은 '투표'
    pager.replaceChildren(
      h('button', { type: 'button', class: 'pg arrow', 'aria-label': '이전 쪽', disabled: draft.page === 0, onclick: () => goto(draft.page - 1) }, '◀'),
      ...Array.from({ length: VOTE_PAGE + 1 }, (_, p) => btn(p)),
      h('button', { type: 'button', class: 'pg arrow', 'aria-label': '다음 쪽', disabled: draft.page === VOTE_PAGE, onclick: () => goto(draft.page + 1) }, '▶'));

    if (draft.page === VOTE_PAGE) {
      nextBtn.textContent = '제출하기';
      nextBtn.className = 'btn primary submit';
      nextBtn.onclick = onSubmit;
    } else {
      nextBtn.textContent = draft.page === VOTE_PAGE - 1 ? '투표하러 가기 ▶' : '다음 질문 ▶';
      nextBtn.className = 'btn primary';
      nextBtn.onclick = () => goto(draft.page + 1);
    }
  }

  // 질문 칸: 표 위에 고정되어 스크롤해도 항상 보여요.
  function renderCrit() {
    const p = draft.page;
    const isVote = p === VOTE_PAGE;
    critBox.replaceChildren(h('div', { class: 'crit' },
      h('div', { class: 'crit-badge' }, isVote ? '🏆' : `Q${p + 1}`),
      h('div', { class: 'crit-text' },
        h('p', { class: 'crit-no' }, isVote ? '마지막 · 1~3등 투표' : `질문 ${p + 1} / ${CRITERIA.length} · ${CRITERIA[p].short}`),
        h('p', { class: 'crit-q' }, isVote ? '가장 인상 깊었던 작품을 1등부터 3등까지 골라주세요.' : CRITERIA[p].text))));
  }

  function renderPage() {
    renderCrit();
    if (!works.length) { pageBox.replaceChildren(h('p', { class: 'empty' }, '아직 작품이 없어요.')); return; }
    if (draft.page === VOTE_PAGE) return renderVotePage();
    const c = draft.page;
    const own = ownId();
    const rows = works.map((w) => {
      if (w.id === own) {
        return h('tr', { class: 'own' },
          h('th', { scope: 'row' }, workLabel(w)),
          h('td', { colspan: SCALE.length }, '본인 작품 · 채점하지 않아요'));
      }
      const val = scoreOf(w.id, c);
      return h('tr', { class: highlightMissing && !val ? 'missing' : '' },
        h('th', { scope: 'row' }, workLabel(w)),
        ...SCALE.map((s) => {
          const input = h('input', { type: 'radio', name: `c${c}-${w.id}`, value: String(s), 'aria-label': `${w.number}번 작품 ${s}점` });
          input.checked = val === s;
          input.addEventListener('change', () => {
            (draft.scores[w.id] ||= [null, null, null, null, null])[c] = s;
            input.closest('tr').classList.remove('missing');
            save(); renderPager(); renderProgress();
          });
          return h('td', {}, h('label', { class: 'cell' }, input, h('span', { class: 'box', 'aria-hidden': 'true' })));
        }));
    });
    pageBox.replaceChildren(
      h('table', { class: 'score-table' },
        h('thead', {}, h('tr', {},
          h('th', { scope: 'col' }, '작품'),
          ...SCALE.map((s) => h('th', { scope: 'col' }, h('b', {}, `${s}점`), h('small', {}, SCALE_WORDS[s]))))),
        h('tbody', {}, rows)));
  }

  function workLabel(w) {
    return h('button', { type: 'button', class: 'work-link', title: '작품 보기', onclick: () => onOpenWork(w.id) },
      h('b', {}, `${w.number}번`), h('span', {}, w.title || ''));
  }

  function renderVotePage() {
    const options = ratable();
    const need = voteNeed();
    const selects = [];
    const refreshDisabled = () => selects.forEach((sel, i) => {
      [...sel.options].forEach((o) => { o.disabled = !!o.value && draft.top3.some((id, j) => j !== i && id === o.value); });
    });
    const rows = VOTE_LABELS.slice(0, need).map((label, i) => {
      const sel = h('select', { class: `vote-select ${highlightMissing && !draft.top3[i] ? 'need' : ''}` },
        h('option', { value: '' }, '작품 선택'),
        ...options.map((w) => h('option', { value: w.id }, `${w.number}번 · ${w.title || ''}`)));
      sel.value = options.some((w) => w.id === draft.top3[i]) ? draft.top3[i] : '';
      sel.addEventListener('change', () => {
        draft.top3[i] = sel.value;
        sel.classList.remove('need');
        refreshDisabled(); save(); renderPager(); renderProgress();
      });
      selects.push(sel);
      return h('label', { class: 'vote-row' }, h('span', { class: 'vote-label' }, label), sel);
    });
    refreshDisabled();
    const missing = CRITERIA.map((_, c) => missingOnPage(c).length);
    pageBox.replaceChildren(
      h('p', { class: 'small muted', style: 'margin:4px 0 10px' }, '본인 작품은 고를 수 없어요. 1등 3점, 2등 2점, 3등 1점으로 모아요.'),
      h('div', { class: 'vote-box' }, rows),
      h('div', { class: 'checklist' },
        h('p', { class: 'small' }, h('b', {}, '제출 전 확인')),
        h('ul', {},
          ...CRITERIA.map((cr, c) => h('li', { class: missing[c] === 0 ? 'ok' : '' },
            `질문 ${c + 1}. ${cr.short}`, missing[c] ? h('span', { class: 'muted' }, ` (${missing[c]}개 남음)`) : null)),
          h('li', { class: voteDone() ? 'ok' : '' }, '1~3등 투표')),
        h('p', { class: 'small muted' }, '⚠️ 제출한 뒤에는 고칠 수 없어요.')));
  }

  function renderProgress() {
    if (done) { handleText.textContent = '제출 완료 ✓'; return; }
    const r = ratable();
    const total = r.length * CRITERIA.length + voteNeed();
    let filled = 0;
    r.forEach((w) => CRITERIA.forEach((_, c) => { if (scoreOf(w.id, c)) filled++; }));
    const ids = r.map((w) => w.id);
    filled += new Set(draft.top3.filter((id) => ids.includes(id))).size;
    handleText.textContent = total ? `${filled} / ${total}` : '';
    handleText.style.setProperty('--pct', total ? `${Math.round((filled / total) * 100)}%` : '0%');
  }

  function renderDone() {
    el.classList.add('done');
    body.replaceChildren(h('div', { class: 'done-box' },
      h('p', { class: 'done-emoji' }, '🎉'),
      h('h3', {}, '채점표를 제출했어요!'),
      h('p', {}, `학번 ${done.studentId} · ${fmtDateTime(new Date(done.at))}`),
      h('p', { class: 'small muted' }, '제출한 채점표는 고칠 수 없어요. 계속 작품을 감상하고 코멘트를 남겨 보세요.')));
    renderProgress();
  }

  /* ---------- 제출 ---------- */
  async function onSubmit() {
    highlightMissing = true;
    const { studentId } = entry();
    if (!isValidStudentId(studentId)) { toast('입장 정보(학번)를 다시 확인해 주세요'); return; }
    const firstMissing = CRITERIA.findIndex((_, c) => missingOnPage(c).length > 0);
    if (firstMissing >= 0) {
      toast(`질문 ${firstMissing + 1}에 아직 채점하지 않은 작품이 ${missingOnPage(firstMissing).length}개 있어요`);
      goto(firstMissing); return;
    }
    if (!voteDone()) { toast('1~3등을 모두 서로 다른 작품으로 골라 주세요'); renderPage(); return; }

    const ok = await confirmDialog({
      title: '채점표를 제출할까요?',
      message: h('div', {}, h('p', {}, who.textContent), h('p', {}, '제출한 뒤에는 고칠 수 없어요.')),
      ok: '제출하기', cancel: '다시 볼게요',
    });
    if (!ok) return;

    const ids = ratable().map((w) => w.id);
    const scores = {};
    ids.forEach((id) => { scores[id] = CRITERIA.map((_, c) => scoreOf(id, c)); });
    const payload = { studentId, ownWorkId: ownId(), scores, top3: draft.top3.slice(0, voteNeed()) };
    nextBtn.disabled = true;
    nextBtn.textContent = '제출하는 중…';
    try {
      await submit(payload);
      done = { studentId, at: Date.now() };
      store.set(DONE_KEY, done);
      toast('제출 완료! 수고했어요 🎉');
      renderDone();
      onDone && onDone();
    } catch (e) {
      console.error(e);
      const closed = e && (e.code === 'permission-denied' || /permission/i.test(e.message));
      toast(closed ? '전시가 닫혀서 제출할 수 없어요. 선생님께 알려 주세요.' : '제출하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요. (입력한 내용은 그대로 있어요)', 5000);
      nextBtn.disabled = false;
      renderPager();
    }
  }

  /* ---------- 바깥에서 쓰는 기능 ---------- */
  function refresh() {
    if (done) { renderDone(); return; }
    draft.top3 = draft.top3.map((id) => (id && id === ownId() ? '' : id)); // 본인 작품이 투표에 들어가 있으면 빼기
    renderWho(); renderPager(); renderPage(); renderProgress();
  }
  function setWorks(list) { works = list; refresh(); }

  if (done) renderDone();
  else savedText.textContent = draft.savedAt ? '✓ 이 기기에 저장된 내용을 불러왔어요' : '입력하면 이 기기에 자동 저장돼요';

  return { setWorks, refresh, isDone: () => !!done, open: () => toggle(true) };
}
