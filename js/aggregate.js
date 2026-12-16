// 채점표를 작품별로 모아서 평균·투표 점수를 계산해요.
import { CRITERIA, VOTE_POINTS } from './rubric.js';

export function aggregate(works, submissions) {
  const n = CRITERIA.length;
  const acc = new Map(works.map((w) => [w.id, {
    sums: Array(n).fill(0), counts: Array(n).fill(0), votes: [0, 0, 0], ownCount: 0,
  }]));

  for (const s of submissions) {
    for (const [wid, arr] of Object.entries(s.scores || {})) {
      const a = acc.get(wid);
      if (!a || !Array.isArray(arr)) continue;
      arr.forEach((v, i) => {
        if (i < n && typeof v === 'number' && v >= 1 && v <= 5) { a.sums[i] += v; a.counts[i]++; }
      });
    }
    (s.top3 || []).forEach((wid, i) => { const a = acc.get(wid); if (a && i < 3) a.votes[i]++; });
    if (s.ownWorkId && acc.has(s.ownWorkId)) acc.get(s.ownWorkId).ownCount++;
  }

  return works.map((work) => {
    const a = acc.get(work.id);
    const avgs = a.sums.map((s, i) => (a.counts[i] ? s / a.counts[i] : null));
    const valid = avgs.filter((x) => x != null);
    return {
      work,
      avgs,
      total: valid.length ? valid.reduce((x, y) => x + y, 0) : null, // 5개 항목 평균의 합 (25점 만점)
      raters: Math.max(0, ...a.counts),
      votes: a.votes,
      votePoints: a.votes.reduce((sum, v, i) => sum + v * VOTE_POINTS[i], 0),
      ownCount: a.ownCount,
    };
  });
}

export const round2 = (x) => (x == null ? '' : Math.round(x * 100) / 100);
