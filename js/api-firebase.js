// 실제 Firebase와 주고받는 부분 (선생님이 고칠 필요 없어요)
//
// 데이터 구조
// exhibitions/{전시}            : className, title, isOpen, createdAt
//   works/{작품}                : number, title, description, imageUrl, thumbUrl, width, height, imagePath, thumbPath
//   submissions/{채점표}        : studentId, ownWorkId, scores{작품ID: [1~5 ×5]}, top3[작품ID×3], createdAt
//   comments/{코멘트}           : workId, text, createdAt          (학생 모두 읽기 가능, 익명)
//   commentAuthors/{같은 ID}    : studentId, createdAt             (교사만 읽기 가능)
//   guestbook/{쪽지}            : text, createdAt
//   guestbookAuthors/{같은 ID}  : studentId, createdAt             (교사만 읽기 가능)

import { firebaseConfig } from './firebase-config.js';
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {
  getFirestore, collection, doc, getDocs, setDoc, addDoc, updateDoc, deleteDoc,
  onSnapshot, query, orderBy, limit, serverTimestamp, writeBatch,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';
import {
  getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut,
} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const storage = getStorage(app);
const auth = getAuth(app);

export const mode = 'firebase';

const exRef = (exId) => doc(db, 'exhibitions', exId);
const col = (exId, name) => collection(db, 'exhibitions', exId, name);
const toDate = (t) => (t && typeof t.toDate === 'function' ? t.toDate() : t instanceof Date ? t : null);
const fromDoc = (d) => {
  const o = { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) };
  if ('createdAt' in o) o.createdAt = toDate(o.createdAt);
  return o;
};
const rows = (snap) => snap.docs.map(fromDoc);

/* ---------------- 학생 화면 ---------------- */

export function watchExhibition(exId, cb, onError) {
  return onSnapshot(exRef(exId), (s) => cb(s.exists() ? fromDoc(s) : null), onError);
}

export function watchWorks(exId, cb, onError) {
  return onSnapshot(query(col(exId, 'works'), orderBy('number')), (s) => cb(rows(s)), onError);
}

export async function submitScoresheet(exId, data) {
  await addDoc(col(exId, 'submissions'), { ...data, createdAt: serverTimestamp() });
}

export function watchComments(exId, cb, onError) {
  return onSnapshot(query(col(exId, 'comments'), orderBy('createdAt', 'desc'), limit(1000)), (s) => cb(rows(s)), onError);
}

export function watchGuestbook(exId, cb, onError) {
  return onSnapshot(query(col(exId, 'guestbook'), orderBy('createdAt', 'desc'), limit(500)), (s) => cb(rows(s)), onError);
}

// 글은 공개 문서에, 학번은 교사만 볼 수 있는 문서에 '같은 ID'로 동시에 저장해요.
async function addWithAuthor(exId, kind, data, studentId) {
  const r = doc(col(exId, kind));
  const batch = writeBatch(db);
  batch.set(r, { ...data, createdAt: serverTimestamp() });
  batch.set(doc(db, 'exhibitions', exId, `${kind === 'comments' ? 'comment' : 'guestbook'}Authors`, r.id), {
    studentId, createdAt: serverTimestamp(),
  });
  await batch.commit();
}
export const addComment = (exId, workId, text, studentId) => addWithAuthor(exId, 'comments', { workId, text }, studentId);
export const addGuestbook = (exId, text, studentId) => addWithAuthor(exId, 'guestbook', { text }, studentId);

/* ---------------- 교사 화면 ---------------- */

export function onAuthChange(cb) {
  return onAuthStateChanged(auth, (u) => cb(u ? { email: u.email, name: u.displayName } : null));
}
export async function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}
export const signOutUser = () => signOut(auth);

export async function listExhibitions() {
  return rows(await getDocs(query(collection(db, 'exhibitions'), orderBy('createdAt', 'desc'))));
}
export async function createExhibition({ className, title }) {
  const r = await addDoc(collection(db, 'exhibitions'), { className, title, isOpen: false, createdAt: serverTimestamp() });
  return r.id;
}
export const updateExhibition = (exId, patch) => updateDoc(exRef(exId), patch);

export async function listWorks(exId) {
  return rows(await getDocs(query(col(exId, 'works'), orderBy('number'))));
}

function uploadOne(path, blob, onBytes) {
  return new Promise((resolve, reject) => {
    const task = uploadBytesResumable(ref(storage, path), blob, {
      contentType: blob.type,
      cacheControl: 'public, max-age=31536000',
    });
    task.on('state_changed', (s) => onBytes(s.bytesTransferred), reject,
      async () => resolve(await getDownloadURL(task.snapshot.ref)));
  });
}

export async function uploadWork(exId, processed, meta, onProgress) {
  const { large, thumb } = processed;
  const r = doc(col(exId, 'works'));
  const base = `exhibitions/${exId}/works/${r.id}`;
  const imagePath = `${base}/large.${large.ext}`;
  const thumbPath = `${base}/thumb.${thumb.ext}`;
  const total = large.blob.size + thumb.blob.size;
  const sent = { a: 0, b: 0 };
  const report = () => onProgress && onProgress((sent.a + sent.b) / total);
  const [imageUrl, thumbUrl] = await Promise.all([
    uploadOne(imagePath, large.blob, (n) => { sent.a = n; report(); }),
    uploadOne(thumbPath, thumb.blob, (n) => { sent.b = n; report(); }),
  ]);
  await setDoc(r, {
    ...meta, imageUrl, thumbUrl, imagePath, thumbPath,
    width: large.width, height: large.height, createdAt: serverTimestamp(),
  });
  return r.id;
}

export const updateWork = (exId, workId, patch) => updateDoc(doc(db, 'exhibitions', exId, 'works', workId), patch);

export async function deleteWork(exId, work) {
  for (const p of [work.imagePath, work.thumbPath]) {
    if (!p) continue;
    try { await deleteObject(ref(storage, p)); } catch (e) { if (e.code !== 'storage/object-not-found') throw e; }
  }
  await deleteDoc(doc(db, 'exhibitions', exId, 'works', work.id));
}

export async function listSubmissions(exId) {
  return rows(await getDocs(query(col(exId, 'submissions'), orderBy('createdAt'))));
}
export const deleteSubmission = (exId, id) => deleteDoc(doc(db, 'exhibitions', exId, 'submissions', id));

async function listWithAuthors(exId, kind) {
  const authorsName = `${kind === 'comments' ? 'comment' : 'guestbook'}Authors`;
  const [items, authors] = await Promise.all([
    getDocs(query(col(exId, kind), orderBy('createdAt', 'desc'))),
    getDocs(col(exId, authorsName)),
  ]);
  const map = new Map(authors.docs.map((d) => [d.id, d.data().studentId]));
  return rows(items).map((x) => ({ ...x, studentId: map.get(x.id) || '' }));
}
export const listCommentsWithAuthors = (exId) => listWithAuthors(exId, 'comments');
export const listGuestbookWithAuthors = (exId) => listWithAuthors(exId, 'guestbook');

async function deleteWithAuthor(exId, kind, id) {
  const batch = writeBatch(db);
  batch.delete(doc(db, 'exhibitions', exId, kind, id));
  batch.delete(doc(db, 'exhibitions', exId, `${kind === 'comments' ? 'comment' : 'guestbook'}Authors`, id));
  await batch.commit();
}
export const deleteComment = (exId, id) => deleteWithAuthor(exId, 'comments', id);
export const deleteGuestbook = (exId, id) => deleteWithAuthor(exId, 'guestbook', id);

export async function deleteExhibition(exId) {
  for (const w of await listWorks(exId)) await deleteWork(exId, w);
  for (const name of ['submissions', 'comments', 'commentAuthors', 'guestbook', 'guestbookAuthors']) {
    const snap = await getDocs(col(exId, name));
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db);
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
      await batch.commit();
    }
  }
  await deleteDoc(exRef(exId));
}
