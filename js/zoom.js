// 사진 크게 보기 + 확대 (PhotoSwipe 라이브러리 사용)
import PhotoSwipe from 'https://cdn.jsdelivr.net/npm/photoswipe@5.4.4/dist/photoswipe.esm.min.js';
import { openLayer } from './util.js';

let active = null;
export const currentZoom = () => active; // 지금 열려 있는 확대 화면 (없으면 null)

export function openZoom(works, index) {
  const pswp = new PhotoSwipe({
    dataSource: works.map((w) => ({
      src: w.imageUrl, msrc: w.thumbUrl, width: w.width, height: w.height, alt: `${w.number}번 ${w.title || ''}`,
    })),
    index,
    bgOpacity: 0.96,
    secondaryZoomLevel: 1, // 두 번 탭하면 실제 크기(100%)로
    maxZoomLevel: 3,
    wheelToZoom: true,
    showHideAnimationType: 'fade',
    closeTitle: '닫기', zoomTitle: '확대/축소', arrowPrevTitle: '이전 작품', arrowNextTitle: '다음 작품',
    errorMsg: '사진을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.',
  });

  pswp.on('uiRegister', () => {
    pswp.ui.registerElement({
      name: 'caption', order: 9, isButton: false, appendTo: 'root',
      onInit: (el, p) => {
        const update = () => {
          const w = works[p.currIndex];
          el.textContent = `${w.number}번 · ${w.title || ''}`;
        };
        p.on('change', update);
        update();
      },
    });
    pswp.ui.registerElement({
      name: 'zoom-tip', order: 10, isButton: false, appendTo: 'root',
      onInit: (el) => {
        el.textContent = '두 번 톡톡 누르거나 두 손가락으로 벌리면 확대돼요';
        setTimeout(() => el.classList.add('hide'), 3500);
      },
    });
  });

  // 휴대폰 뒤로 가기 버튼으로도 닫히게
  let closed = false;
  openLayer(() => { if (!closed) { closed = true; pswp.close(); } });
  pswp.on('close', () => { active = null; if (!closed) { closed = true; history.back(); } });

  active = pswp;
  document.body.classList.add('zooming');
  pswp.on('destroy', () => { document.body.classList.remove('zooming'); if (active === pswp) active = null; });
  pswp.init();
  return pswp;
}
