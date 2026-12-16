// Firebase 설정이 아직 없으면 '데모 모드'(저장 안 되는 미리보기)로, 있으면 실제 Firebase로 연결해요.
// 주소 끝에 ?demo 를 붙이면 설정이 있어도 데모 모드로 볼 수 있어요.
import { firebaseConfig } from './firebase-config.js';

const forceDemo = new URLSearchParams(location.search).has('demo');
export const IS_DEMO = forceDemo || !firebaseConfig.apiKey || firebaseConfig.apiKey.includes('여기에');

export const api = IS_DEMO ? await import('./api-demo.js') : await import('./api-firebase.js');
