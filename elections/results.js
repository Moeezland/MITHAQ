import { initializeApp, getApps } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, signOut, setPersistence, browserLocalPersistence } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, getDoc, collection, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';

const firebaseConfig = {
  apiKey: 'AIzaSyCfSYT2lSL_om-L-BqhqwAWJn5nrWL81_UE',
  authDomain: 'org-of-islamic-micronations.firebaseapp.com',
  projectId: 'org-of-islamic-micronations',
  storageBucket: 'org-of-islamic-micronations.firebasestorage.app',
  messagingSenderId: '829777100801',
  appId: '1:829777100801:web:1ef368e3c5f522811f4000'
};
const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app), db = getFirestore(app);
await setPersistence(auth, browserLocalPersistence);
const $ = id => document.getElementById(id);
const ballotId = new URLSearchParams(location.search).get('id') || sessionStorage.getItem('mithaqSelectedBallotId');
const colors = ['#205d8b','#e1a23b','#3a9678','#8b6bb1','#d46b6b','#6d879b','#b4a23c','#5b83c4'];

function msg(id, text, type='info') { const el=$(id); el.className=`notice ${type}`; el.textContent=text; }
function put(tag, text, cls) { const el=document.createElement(tag); el.textContent=text ?? ''; if(cls) el.className=cls; return el; }
function dateOf(v) { return v?.toDate ? v.toDate() : new Date(v); }

async function verifyDelegate(user) {
  const ds = await getDoc(doc(db,'Delegates',user.uid));
  if (!ds.exists()) throw new Error('No MITHAQ delegate profile was found.');
  const d=ds.data();
  if (d.status !== 'Active' || d.votingAuthorised !== true || !d.memberStateId)
    throw new Error('This account is not an active, authorised voting delegate.');
  const ms=await getDoc(doc(db,'MemberStates',d.memberStateId));
  if (!ms.exists() || !/member/i.test(String(ms.data().membershipStatus || '')))
    throw new Error('Your member state is not currently eligible to view electoral results.');
}
function render(ballot, votes) {
  const options=Array.isArray(ballot.options)?ballot.options:[];
  const counts=options.map((_,i)=>votes.filter(v=>Number(v.optionIndex)===i).length);
  const total=counts.reduce((a,b)=>a+b,0);
  const closed=ballot.status==='Closed' || dateOf(ballot.closesAt).getTime()<=Date.now();
  $('ballotTitle').textContent=ballot.title || 'Untitled ballot';
  $('ballotMeta').textContent=`${ballot.type || 'OIM Vote'} · ${closed?'Closed':'Voting period still open'}`;
  $('statusPill').textContent=closed?'Closed':'Open';
  $('statusPill').className=`pill ${closed?'closed':'open'}`;

  const legend=$('legend'), body=$('tallyBody'), info=$('ballotInfo');
  legend.replaceChildren(); body.replaceChildren(); info.replaceChildren();
  const pie=$('pieChart');
  if (total===0) {
    pie.style.background='#e8edf3';
    pie.textContent='No votes';
    $('pieTotal').textContent='0 votes';
  } else {
    let start=0;
    const segments=counts.map((count,i)=>{
      const end=start+(count/total*100);
      const part=`${colors[i%colors.length]} ${start}% ${end}%`;
      start=end; return part;
    });
    pie.style.background=`conic-gradient(${segments.join(',')})`;
    pie.textContent='';
    $('pieTotal').textContent=`${total}\nVOTES`;
  }
  options.forEach((option,i)=>{
    const count=counts[i], pct=total?count/total*100:0;
    const item=document.createElement('div'); item.className='legend-item';
    const swatch=put('span','', 'legend-swatch'); swatch.style.background=colors[i%colors.length];
    const label=put('span',option,'legend-label');
    const value=put('strong',`${count} · ${pct.toFixed(1)}%`);
    item.append(swatch,label,value); legend.append(item);
    const tr=document.createElement('tr');
    tr.append(put('td',option),put('td',String(count)),put('td',`${pct.toFixed(1)}%`));
    body.append(tr);
  });
  $('totalRow').textContent=`Total recorded votes: ${total}`;
  const fields=[
    ['Ballot type',ballot.type || 'OIM Vote'],
    ['Published',dateOf(ballot.publishedAt || ballot.createdAt).toLocaleString()],
    ['Voting closes',dateOf(ballot.closesAt).toLocaleString()],
    ['Status',closed?'Closed':'Open']
  ];
  fields.forEach(([k,v])=>{ const box=document.createElement('div'); box.className='meta-item'; box.append(put('span',k,'meta-label'),put('strong',v)); info.append(box); });
  if (!closed) msg('resultsNotice','This ballot is still open. These figures are provisional and may change until the deadline.','info');
  else msg('resultsNotice','Final results are displayed for this closed ballot.','success');
}

async function load() {
  if (!ballotId) throw new Error('No ballot was specified. Return to the dashboard and select a closed ballot.');
  const bs=await getDoc(doc(db,'Elections',ballotId));
  if (!bs.exists()) throw new Error('This ballot could not be found.');
  const ballot={id:bs.id,...bs.data()};
  if (ballot.published!==true) throw new Error('This ballot has not been published.');
  if (ballot.resultsStatus !== 'Approved' || ballot.resultsPublished !== true) {
    throw new Error('These results have not been approved for publication by the Electoral Administration.');
  }
  const vs=await getDocs(query(collection(db,'ElectionVotes'),where('electionId','==',ballotId)));
  render(ballot,vs.docs.map(d=>d.data()));
}
$('signOut').addEventListener('click',()=>signOut(auth));
onAuthStateChanged(auth,async user=>{
  if(!user){
    $('loadingPanel').hidden=false;
    $('resultsPanel').hidden=true;
    $('signOut').hidden=true;
    $('sessionMessage').textContent='Your MITHAQ session was not found. Please return to the Delegate Voting Portal, sign in there, and then open these results again.';
    return;
  }
  try{
    await verifyDelegate(user);
    $('loadingPanel').hidden=true;
    $('resultsPanel').hidden=false;
    $('signOut').hidden=false;
    $('delegateIdentity').textContent=user.email||'Authorised delegate';
    await load();
  }catch(err){
    $('loadingPanel').hidden=false;
    $('resultsPanel').hidden=true;
    $('sessionMessage').textContent=err.message||'Your current session is not authorised to view these results.';
  }
});
