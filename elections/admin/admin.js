import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, collection, doc, getDoc, getDocs, addDoc, updateDoc, query, orderBy, serverTimestamp, Timestamp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
export {
  collection,
  doc,
  getDocs,
  addDoc,
  updateDoc,
  query,
  orderBy,
  serverTimestamp,
  Timestamp
};

export const firebaseConfig = {
  apiKey: 'AIzaSyCfSYT2lSL_omL-BqhqwAWJn5nrWL81_UE',
  authDomain: 'org-of-islamic-micronations.firebaseapp.com',
  projectId: 'org-of-islamic-micronations',
  storageBucket: 'org-of-islamic-micronations.firebasestorage.app',
  messagingSenderId: '829777100801',
  appId: '1:829777100801:web:1ef368e3c5f522811f4000'
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const $ = (id) => document.getElementById(id);

export function showNotice(type, message) {
  const appPanel = $('appPanel');
  const el = appPanel && !appPanel.hidden
    ? $('adminNotice')
    : $('loginNotice');

  if (!el) return;
  el.className = `notice ${type}`;
  el.textContent = message;
}

export async function getAdminProfile(user) {
  const snap = await getDoc(doc(db, 'ElectoralAdmins', user.uid));
  if (!snap.exists()) throw new Error('This account is not on the Electoral Administration allowlist.');
  const profile = snap.data();
  if (profile.active !== true) throw new Error('Your Electoral Administrator access is inactive.');
  return profile;
}

export function requireAdmin(onReady) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      $('loginPanel')?.removeAttribute('hidden');
      $('appPanel')?.setAttribute('hidden', '');
      return;
    }
    try {
      const profile = await getAdminProfile(user);
      $('loginPanel')?.setAttribute('hidden', '');
      $('appPanel')?.removeAttribute('hidden');
      $('adminIdentity') && ($('adminIdentity').textContent = profile.email || user.email || 'Administrator');
      await onReady(user, profile);
    } catch (error) {
      await signOut(auth);
      $('loginPanel')?.removeAttribute('hidden');
      $('appPanel')?.setAttribute('hidden', '');
      showNotice('error', error.message);
    }
  });
}

export async function loginAdmin(email, password) {
  const credential = await signInWithEmailAndPassword(auth, email, password);
  try {
    return await getAdminProfile(credential.user);
  } catch (error) {
    await signOut(auth);
    throw error;
  }
}

export function bindLoginForm() {
  const form = $('adminLoginForm');
  if (!form) return;
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('loginButton');
    button.disabled = true;
    button.textContent = 'Checking access…';
    try {
      await loginAdmin($('email').value.trim().toLowerCase(), $('password').value);
      showNotice('success', 'Administrator access verified.');
    } catch (error) {
      showNotice('error', error.message || 'Sign-in failed.');
    } finally {
      button.disabled = false;
      button.textContent = 'Sign in';
    }
  });
}

export async function logoutAdmin() {
  await signOut(auth);
  location.reload();
}

export function formatDate(value) {
  if (!value) return '—';
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}
