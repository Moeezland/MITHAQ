import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import {
  getFirestore, doc, getDoc, collection, getDocs, query, where,
  runTransaction, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCfSYT2lSL_omL-BqhqwAWJn5nrWL81_UE',
  authDomain: 'org-of-islamic-micronations.firebaseapp.com',
  projectId: 'org-of-islamic-micronations',
  storageBucket: 'org-of-islamic-micronations.firebasestorage.app',
  messagingSenderId: '829777100801',
  appId: '1:829777100801:web:1ef368e3c5f522811f4000'
};
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
await setPersistence(auth, browserLocalPersistence);
const $ = id => document.getElementById(id);
let voter = null;

function notice(id, message, type='info') {
  const el = $(id); el.className = `notice ${type}`; el.textContent = message;
}
function asDate(value) {
  return value?.toDate ? value.toDate() : new Date(value);
}
function isOpen(ballot) {
  return ballot.published === true && ballot.status === 'Open' &&
    asDate(ballot.closesAt).getTime() > Date.now();
}
function safeText(tag, text, className) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  el.textContent = text ?? '';
  return el;
}
function voteDocId(electionId, stateId) {
  return `${encodeURIComponent(electionId)}__${encodeURIComponent(stateId)}`;
}

async function loadVoter(user) {
  const snap = await getDoc(doc(db, 'Delegates', user.uid));
  if (!snap.exists()) throw new Error('No MITHAQ delegate profile was found for this account.');
  const delegate = snap.data();
  if (delegate.status !== 'Active') throw new Error('Your MITHAQ ID is inactive. Contact OIM Administration.');
  if (!delegate.memberStateId) throw new Error('Your profile has no member-state affiliation.');
  if (delegate.votingAuthorised !== true) throw new Error('Your delegate account has not been authorised to vote.');
  const stateSnap = await getDoc(doc(db, 'MemberStates', delegate.memberStateId));
  if (!stateSnap.exists()) throw new Error('Your affiliated member state could not be found.');
  const state = stateSnap.data();
  if (!/member/i.test(String(state.membershipStatus || ''))) {
    throw new Error('Only eligible OIM member states may cast votes. Contact OIM Administration if this is incorrect.');
  }
  return {
    uid: user.uid,
    email: user.email || '',
    memberStateId: delegate.memberStateId,
    stateName: state.name || delegate.memberStateId
  };
}

async function getVotes(electionId) {
  const snap = await getDocs(query(collection(db, 'ElectionVotes'), where('electionId', '==', electionId)));
  return snap.docs.map(d => ({ id: d.id, ...d.data() }));
}
function renderResults(host, ballot, votes) {
  const total = votes.length;
  const wrap = document.createElement('div');
  wrap.className = 'results';
  wrap.append(safeText('p', `${total} vote${total === 1 ? '' : 's'} recorded`, 'help'));
  (ballot.options || []).forEach((option, index) => {
    const count = votes.filter(v => Number(v.optionIndex) === index).length;
    const pct = total ? Math.round(count / total * 100) : 0;
    const line = document.createElement('div'); line.className = 'result-line';
    const top = document.createElement('div'); top.className = 'result-top';
    top.append(safeText('strong', option), safeText('span', `${count} · ${pct}%`));
    const bar = document.createElement('div'); bar.className = 'bar';
    const fill = document.createElement('span'); fill.style.width = `${pct}%`; bar.append(fill);
    line.append(top, bar); wrap.append(line);
  });
  host.append(wrap);
}
async function renderBallot(ballot, open) {
  const card = document.createElement('article'); card.className = 'ballot-card';
  const heading = document.createElement('div'); heading.className = 'section-head';
  const title = safeText('h3', ballot.title || 'Untitled ballot');
  const status = safeText('span', open ? 'Open' : 'Closed', `pill ${open ? 'open' : 'closed'}`);
  heading.append(title, status);
  card.append(heading);
  card.append(safeText('div', ballot.type || 'OIM Vote', 'eyebrow'));
  if (ballot.description) card.append(safeText('p', ballot.description, 'ballot-description'));
  card.append(safeText('p', `Closes: ${asDate(ballot.closesAt).toLocaleString()}`, 'help'));

  if (open) {
    const voteId = voteDocId(ballot.id, voter.memberStateId);
    const existing = await getDoc(doc(db, 'ElectionVotes', voteId));
    if (existing.exists()) {
      card.append(safeText('p', 'Your member state has already submitted a vote in this ballot.', 'notice info'));
    } else {
      const form = document.createElement('form'); form.className = 'vote-form';
      const label = safeText('div', `Cast your state's vote · ${voter.stateName}`, 'help');
      form.append(label);
      (ballot.options || []).forEach((option, index) => {
        const row = document.createElement('label'); row.className = 'vote-option';
        const radio = document.createElement('input'); radio.type = 'radio'; radio.name = 'choice'; radio.value = String(index); radio.required = true;
        row.append(radio, document.createTextNode(option)); form.append(row);
      });
      const button = safeText('button', 'Submit vote'); button.type = 'submit';
      form.append(button);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        const selected = form.querySelector('input[name="choice"]:checked');
        if (!selected) return;
        button.disabled = true; button.textContent = 'Submitting…';
        try {
          await runTransaction(db, async tx => {
            const currentBallot = await tx.get(doc(db, 'Elections', ballot.id));
            const voteRef = doc(db, 'ElectionVotes', voteId);
            const previousVote = await tx.get(voteRef);
            if (!currentBallot.exists()) throw new Error('This ballot no longer exists.');
            const current = currentBallot.data();
            if (!isOpen(current)) throw new Error('The voting period has ended.');
            if (previousVote.exists()) throw new Error('Your member state has already voted.');
            tx.set(voteRef, {
              electionId: ballot.id,
              memberStateId: voter.memberStateId,
              optionIndex: Number(selected.value),
              createdAt: serverTimestamp()
            });
          });
          notice('portalNotice', 'Vote submitted for your member state.', 'success');
          await loadBallots();
        } catch (error) {
          notice('portalNotice', error.message || 'Could not submit vote.', 'error');
          button.disabled = false; button.textContent = 'Submit vote';
        }
      });
      card.append(form);
    }
  } else if (ballot.resultsStatus === 'Approved' && ballot.resultsPublished === true) {
    const votes = await getVotes(ballot.id);
    renderResults(card, ballot, votes);
    const details = safeText('button', 'View full results and pie chart →', 'results-link');
    details.type = 'button';
    details.addEventListener('click', () => showInlineResults(ballot.id));
    card.append(details);
  } else {
    const decision = ballot.resultsStatus === 'Denied'
      ? 'Results were not approved for publication by the Electoral Administration.'
      : 'Voting has closed. Results are awaiting Electoral Administrator approval.';
    card.append(safeText('p', decision, 'help'));
  }
  return card;
}
document.addEventListener('click', event => {
  const link = event.target.closest('a.results-link');
  if (link) {
    const id = new URL(link.href).searchParams.get('id');
    if (id) sessionStorage.setItem('mithaqSelectedBallotId', id);
  }
});


const resultColors = ['#205d8b','#e1a23b','#3a9678','#8b6bb1','#d46b6b','#6d879b','#b4a23c','#5b83c4'];
function resultNode(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text ?? '';
  if (cls) el.className = cls;
  return el;
}
async function showInlineResults(electionId) {
  try {
    const ballotSnap = await getDoc(doc(db, 'Elections', electionId));
    if (!ballotSnap.exists()) throw new Error('This ballot could not be found.');
    const ballot = { id: ballotSnap.id, ...ballotSnap.data() };
    if (ballot.resultsStatus !== 'Approved' || ballot.resultsPublished !== true) {
      throw new Error('These results have not been approved for publication by the Electoral Administration.');
    }
    const voteSnap = await getDocs(query(collection(db, 'ElectionVotes'), where('electionId', '==', electionId)));
    const votes = voteSnap.docs.map(d => d.data());
    const options = Array.isArray(ballot.options) ? ballot.options : [];
    const counts = options.map((_, i) => votes.filter(v => Number(v.optionIndex) === i).length);
    const total = counts.reduce((a,b) => a+b, 0);
    const closed = !isOpen(ballot);

    $('inlineResultsTitle').textContent = ballot.title || 'Election results';
    $('inlineResultsMeta').textContent = `${ballot.type || 'OIM Vote'} · ${closed ? 'Closed' : 'Provisional results — voting is still open'}`;
    notice('inlineResultsNotice', closed ? 'Results for this closed ballot.' : 'This ballot is still open. These figures are provisional and may change.', closed ? 'success' : 'info');

    const legend = $('inlineLegend'), body = $('inlineTallyBody'), info = $('inlineBallotInfo');
    legend.replaceChildren(); body.replaceChildren(); info.replaceChildren();
    const pie = $('inlinePieChart');
    if (!total) {
      pie.style.background = '#e8edf3';
      pie.textContent = 'No votes';
      $('inlinePieTotal').textContent = '0 votes';
    } else {
      let start = 0;
      const segments = counts.map((count, i) => {
        const end = start + count / total * 100;
        const part = `${resultColors[i % resultColors.length]} ${start}% ${end}%`;
        start = end;
        return part;
      });
      pie.style.background = `conic-gradient(${segments.join(',')})`;
      pie.textContent = '';
      $('inlinePieTotal').textContent = `${total}\nVOTES`;
    }
    options.forEach((option, i) => {
      const count = counts[i], pct = total ? count / total * 100 : 0;
      const item = document.createElement('div'); item.className = 'legend-item';
      const swatch = resultNode('span', '', 'legend-swatch');
      swatch.style.background = resultColors[i % resultColors.length];
      item.append(swatch, resultNode('span', option, 'legend-label'), resultNode('strong', `${count} · ${pct.toFixed(1)}%`));
      legend.append(item);
      const tr = document.createElement('tr');
      tr.append(resultNode('td', option), resultNode('td', String(count)), resultNode('td', `${pct.toFixed(1)}%`));
      body.append(tr);
    });
    $('inlineTotalRow').textContent = `Total recorded votes: ${total}`;
    [
      ['Ballot type', ballot.type || 'OIM Vote'],
      ['Published', asDate(ballot.publishedAt || ballot.createdAt).toLocaleString()],
      ['Voting closes', asDate(ballot.closesAt).toLocaleString()],
      ['Status', closed ? 'Closed' : 'Open']
    ].forEach(([k,v]) => {
      const box = document.createElement('div'); box.className = 'meta-item';
      box.append(resultNode('span', k, 'meta-label'), resultNode('strong', v));
      info.append(box);
    });

    $('inlineResultsPanel').hidden = false;
    $('inlineResultsPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (error) {
    notice('portalNotice', error.message || 'Could not load results.', 'error');
  }
}
$('closeInlineResults').addEventListener('click', () => {
  $('inlineResultsPanel').hidden = true;
  $('closedBallots').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

async function loadBallots() {
  const [ballotSnap] = await Promise.all([getDocs(query(collection(db, 'Elections'), where('published', '==', true)))]);
  const ballots = ballotSnap.docs.map(d => ({ id:d.id, ...d.data() }))
    .filter(b => b.published === true)
    .sort((a,b) => asDate(b.publishedAt || b.createdAt).getTime() - asDate(a.publishedAt || a.createdAt).getTime());
  const openHost = $('openBallots'), closedHost = $('closedBallots');
  openHost.replaceChildren(); closedHost.replaceChildren();
  const open = ballots.filter(isOpen), closed = ballots.filter(b => !isOpen(b));
  if (!open.length) openHost.append(safeText('div','There are no open ballots at the moment.','empty'));
  if (!closed.length) closedHost.append(safeText('div','No closed ballots yet. Results will appear here after a ballot closes.','empty'));
  for (const ballot of open) openHost.append(await renderBallot(ballot, true));
  for (const ballot of closed) closedHost.append(await renderBallot(ballot, false));
}

$('loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('loginButton'); button.disabled = true; button.textContent = 'Verifying delegate…';
  try {
    await signInWithEmailAndPassword(auth, $('email').value.trim().toLowerCase(), $('password').value);
  } catch (error) {
    notice('loginNotice', error.message || 'Sign-in failed.', 'error');
  } finally { button.disabled = false; button.textContent = 'Sign in'; }
});
$('signOut').addEventListener('click', () => signOut(auth));
onAuthStateChanged(auth, async user => {
  if (!user) {
    voter = null; $('loginPanel').hidden = false; $('portalPanel').hidden = true; $('signOut').hidden = true; $('delegateIdentity').textContent = '';
    return;
  }
  try {
    voter = await loadVoter(user);
    $('loginPanel').hidden = true; $('portalPanel').hidden = false; $('signOut').hidden = false;
    $('delegateIdentity').textContent = voter.email;
    $('delegateMeta').textContent = `${voter.stateName} · Authorised voting delegate`;
    notice('portalNotice', 'Your voting access is verified.', 'success');
    await loadBallots();
  } catch (error) {
    await signOut(auth);
    $('loginPanel').hidden = false; $('portalPanel').hidden = true;
    notice('loginNotice', error.message || 'You are not authorised to vote.', 'error');
  }
});
