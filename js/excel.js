// 결과를 엑셀(.xlsx) 파일로 만들어 내려받기 (SheetJS 라이브러리 사용, 누를 때만 불러와요)
import { CRITERIA, VOTE_POINTS } from './rubric.js';
import { aggregate, round2 } from './aggregate.js';
import { fmtDateTime } from './util.js';

export async function exportExcel({ ex, works, submissions, comments, guestbook }) {
  const XLSX = await import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs');
  const byId = new Map(works.map((w) => [w.id, w]));
  const label = (id) => { const w = byId.get(id); return w ? `${w.number}번 ${w.title || ''}`.trim() : ''; };
  const num = (id) => byId.get(id)?.number ?? '';
  const wb = XLSX.utils.book_new();

  const add = (name, rows, widths) => {
    const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ 안내: '자료가 없어요' }]);
    if (widths) ws['!cols'] = widths.map((wch) => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  };

  // 1. 작품별 집계
  const agg = aggregate(works, submissions);
  add('작품별 집계', agg.map((a) => {
    const row = { 번호: a.work.number, 제목: a.work.title || '' };
    CRITERIA.forEach((c, i) => { row[`${i + 1}.${c.short} 평균`] = round2(a.avgs[i]); });
    row['루브릭 합계(25점)'] = round2(a.total);
    row['평가 인원'] = a.raters;
    row['1등 표'] = a.votes[0];
    row['2등 표'] = a.votes[1];
    row['3등 표'] = a.votes[2];
    row[`투표 점수(${VOTE_POINTS.join('·')})`] = a.votePoints;
    row['본인 작품 표시 수'] = a.ownCount;
    return row;
  }), [6, 30, ...CRITERIA.map(() => 14), 16, 10, 8, 8, 8, 14, 16]);

  // 2. 채점 원자료 (채점표 1장 × 작품 1개 = 1줄) → 피벗 테이블로 분석하기 좋아요
  const raw = [];
  submissions.forEach((s, si) => {
    for (const w of works) {
      const arr = s.scores?.[w.id];
      if (!arr) continue;
      const row = { 제출순번: si + 1, 학번: s.studentId, 제출시간: fmtDateTime(s.createdAt), 작품번호: w.number, 작품제목: w.title || '' };
      CRITERIA.forEach((c, i) => { row[`${i + 1}.${c.short}`] = arr[i] ?? ''; });
      row['합계'] = arr.reduce((x, y) => x + (Number(y) || 0), 0);
      raw.push(row);
    }
  });
  add('채점 원자료', raw, [8, 10, 17, 8, 30, ...CRITERIA.map(() => 11), 6]);

  // 3. 학생별 제출 · 투표
  add('학생별 제출·투표', submissions.map((s, si) => ({
    제출순번: si + 1, 학번: s.studentId, 제출시간: fmtDateTime(s.createdAt),
    본인작품: s.ownWorkId ? label(s.ownWorkId) : '해당 없음',
    '1등': label(s.top3?.[0]), '2등': label(s.top3?.[1]), '3등': label(s.top3?.[2]),
  })), [8, 10, 17, 28, 28, 28, 28]);

  // 4. 작품 코멘트, 5. 우리들의 한 마디 (작성자 학번 포함: 교사만 보는 파일이에요)
  add('작품 코멘트', comments.map((c) => ({
    작품번호: num(c.workId), 작품제목: byId.get(c.workId)?.title || '(삭제된 작품)', 내용: c.text, 작성자학번: c.studentId, 작성시간: fmtDateTime(c.createdAt),
  })), [8, 28, 60, 10, 17]);
  add('우리들의 한 마디', guestbook.map((g) => ({
    내용: g.text, 작성자학번: g.studentId, 작성시간: fmtDateTime(g.createdAt),
  })), [70, 10, 17]);

  const safe = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '').trim();
  const date = fmtDateTime(new Date()).slice(0, 10);
  XLSX.writeFile(wb, `${safe(ex.className)}_${safe(ex.title)}_결과_${date}.xlsx`);
}
