/* Sarf app demo, copied unchanged from sarf.space (master index.html). */
/* ============================================================
   APPLICATION, transplanted from Jeff's integrated consumer prototype
   ("Sarf_Integrated_Prototype_1.html"). State, router, screen templates,
   validation and the dashboard/report layer are the prototype's own code.

   Removed: the reviewer panel and its SPEC/MAP_GROUPS data, the screen map
   and jump controls, the scenario-selector UI, the developer restart button,
   URL-hash deep links, and every visible "Simulate:" control.

   Changed, per the approved product decisions: one amount-keyed assessment-fee
   rule ($10 first / $20 later under $700 / $35 later at or above $700, no
   Borrowed Extra add-on), and the fee is WITHHELD AT FUNDING — every amount on
   every screen derives from the single money() helper. Named bank partner,
   security-grade, funding-speed and late-fee-amount claims are neutralised.

   Wrapped in an IIFE so its globals cannot collide with the website's.
   ============================================================ */
(function(){
'use strict';


/* =========================================================================
   STATE
========================================================================= */
/* earnedSoFar is hardcoded to $1,000 for this prototype — per Jeff's 9/25/26 spec,
   there's no live payroll earnings-to-date feed here, so it's a fixed constant that
   drives the loan-amount screen's branch: requested <= earnedSoFar goes straight to
   an Already Earned-only offer, requested > earnedSoFar goes to the Borrowed Extra
   eligibility prompt. ewaOnly marks which offer-page mode to render (see SCREENS.offer).
   requestedAmount starts null — nothing is preselected on loan-amount until the
   consumer picks a chip or types a value (revision brief §3.3). accountCreated,
   email, phone, marketingText, marketingEmail, savedOffer and borrowedExtraDeclined
   are all new per the 9/25/26 revision brief — see resetState() below for what a
   Restart clears back to these same defaults. */
const STATE = { fullName:'', requestedAmount:null, earnedSoFar:1000, ewaOnly:false, isFirstLoan:true, history:[], scrolledToBottom:false, revealed:false,
  accountCreated:false, email:'', phone:'', marketingText:false, marketingEmail:false, savedOffer:null, borrowedExtraDeclined:false };
/* Development-only switches. Never set from the UI; see initCore(). */
const PV_DEV = { sim:false };
let current = 'welcome';
let currentParams = {};
const MIN_LOAN = 200, LOAN_CAP = 1500, BRIDGE_CAP = 700;
/* Sarf Financial Assessment fee — the approved amount-keyed rule. The fee depends
   on whether this is the consumer's first assessment and on the amount requested,
   NOT on whether Borrowed Extra is part of the offer. There is no Borrowed Extra
   add-on and no origination charge; Borrowed Extra itself is always 0%. */
const FEE_FIRST = 10, FEE_LATER_UNDER = 20, FEE_LATER_AT_OR_OVER = 35;
const FEE_AMOUNT_BOUNDARY = 700;
const AMOUNT_CHIPS = [200, 500, 750, 1000, 1250, 1500];

/* Resets every piece of demo state Restart is responsible for clearing — not just
   navigation (STATE.history), but account/offer/consent/pending/branch state too,
   per the revision brief's §4 restart requirement. Called by the restart-btn
   handler before it navigates back to Welcome. */
function resetState(){
  STATE.fullName = ''; STATE.requestedAmount = null; STATE.earnedSoFar = 1000;
  STATE.ewaOnly = false; STATE.isFirstLoan = true; STATE.history = [];
  STATE.scrolledToBottom = false; STATE.revealed = false;
  STATE.accountCreated = false; STATE.email = ''; STATE.phone = '';
  STATE.marketingText = false; STATE.marketingEmail = false;
  STATE.savedOffer = null; STATE.borrowedExtraDeclined = false;
}

/* Step numbers double up across a short sub-flow the way 7.6 already covers both
   Pinwheel screens and 7.10 covers the whole Auto Pay group — same idea here for
   7.9, which now covers the offer-choice decision, the whole Plaid bank-linking
   sub-flow (including the new Borrowed Extra decline branch), and the offer page
   itself — and for 7.11, which now also covers the new Pending Payment Setup
   branch. Keeps the progress bar's total (and the short Already-Earned-only
   path's step count) identical regardless of which branch a consumer takes; only
   the "Step 9" / "Step 11" screen count varies between them. offer-saved shares
   step 9 too — it's a detour off the offer screen, not a new step. */
const STEP_OF = { welcome:1, employed:2, 'loan-amount':3, yourinfo:4, verify:5, 'payroll-interstitial':6, 'payroll-vendor':7, 'payroll-auth':7,
  processing:8, 'offer-choice':9, 'bank-interstitial':9, 'bank-vendor':9, 'bank-auth':9, 'borrowed-extra-decline':9, 'processing-update':9, offer:9, 'offer-saved':9, review:10,
  'payments-interstitial':11,'payments-vendor':11,'payments-failure':11, 'payment-pending':11, allset:11, congrats:12 };
const TOTAL_STEPS = Math.max(...Object.values(STEP_OF));
const NO_BAR = new Set(['quota','conn-failed','no-offers','congrats','signin']);

function fmt(n){ return Math.round(n).toLocaleString('en-US'); }
function fmt2(n){ return n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function addDays(base,days){ const d=new Date(base); d.setDate(d.getDate()+days); return d; }
function fmtDate(d){ return d.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}); }
/* Masks a phone number down to its last 4 digits for the Verify screen (brief
   §3.5 — "explicit about the phone number (masked if shown); avoid exposing
   full PII"). Falls back to a fully-generic mask if no digits are on file yet
   (e.g. the screen is opened directly from the reviewer map). */
function maskPhone(phone){
  const digits = (phone||'').replace(/\D/g,'');
  return digits.length >= 4 ? ('•••-•••-'+digits.slice(-4)) : '•••-•••-••••';
}

/* Combo (Already Earned + Borrowed Extra) math — added 9/23/26 per Jeff's spec,
   consumer-facing names finalized 9/25/26 per the revision brief. Max offer =
   lesser of $1,500 and (earned-so-far + $700). Whatever's been earned this pay
   period goes to Already Earned (up to $1,500); anything requested beyond
   that, up to the $700 cap, becomes Borrowed Extra — a 0% loan split into 3
   equal payments across the paychecks after next. */
function maxOffer(){ return Math.min(LOAN_CAP, STATE.earnedSoFar + BRIDGE_CAP); }
function ewaAmt(){ return Math.min(STATE.requestedAmount, STATE.earnedSoFar); }
function bridgeAmt(){ return Math.max(0, STATE.requestedAmount - STATE.earnedSoFar); }
function isCombo(){ return bridgeAmt() > 0; }
function fee(){
  if(STATE.isFirstLoan) return FEE_FIRST;
  return STATE.requestedAmount >= FEE_AMOUNT_BOUNDARY ? FEE_LATER_AT_OR_OVER : FEE_LATER_UNDER;
}
/* Single source of truth for every amount rendered anywhere in the app.
   The assessment fee is WITHHELD AT FUNDING: the consumer receives the requested
   amount minus the fee, and repays principal only. No screen recomputes any of
   this — they all read money(). */
function money(){
  const f = fee(), ewa = ewaAmt(), bridge = bridgeAmt();
  return { fee:f, ewa:ewa, bridge:bridge,
           requested: ewa + bridge,
           received:  ewa + bridge - f,
           ewaDue:    ewa,
           totalRepay: ewa + bridge,
           installments: bridgeInstallments() };
}
/* Builds a point-in-time snapshot of the current offer for the Save/Resume
   journey (revision brief §3.10) — captures amount, split and fee as plain
   numbers so a later restore doesn't depend on STATE still being in the same
   shape. Also used as a graceful fallback if 'offer-saved' or the signin
   resume path is reached without ever having actually saved anything (e.g. a
   reviewer jumping straight there from the screen map) — nothing crashes,
   it just previews against whatever's in STATE right now. */
function snapshotOffer(){
  const amt = STATE.requestedAmount || LOAN_CAP;
  const earned = STATE.earnedSoFar;
  const ewaPart = Math.min(amt, earned);
  const bridgePart = Math.max(0, amt - earned);
  const first = STATE.isFirstLoan;
  const combo = bridgePart > 0;
  const feeVal = first ? FEE_FIRST : (amt >= FEE_AMOUNT_BOUNDARY ? FEE_LATER_AT_OR_OVER : FEE_LATER_UNDER);
  return { requestedAmount:amt, ewaOnly:STATE.ewaOnly, isFirstLoan:first, earnedSoFar:earned,
           ewaAmtVal:ewaPart, bridgeAmtVal:bridgePart, feeVal:feeVal, receivedVal: amt - feeVal };
}
/* Restores a saved offer snapshot into STATE and returns to the offer screen —
   shared by both the "Simulate opening offer link" reviewer control and the
   "Sign in and resume" demo sign-in flow (both are equally valid ways back
   into the same saved offer, per the revision brief §3.10). */
function resumeSavedOffer(){
  if(!STATE.accountCreated){ go('welcome', {replace:true}); return; }
  const so = STATE.savedOffer || snapshotOffer();
  STATE.requestedAmount = so.requestedAmount;
  STATE.ewaOnly = so.ewaOnly;
  STATE.isFirstLoan = so.isFirstLoan;
  STATE.earnedSoFar = so.earnedSoFar;
  go('offer', {});
}
function bridgeInstallments(){
  const total = bridgeAmt();
  if(total <= 0) return [0,0,0];
  const base = Math.floor((total/3)*100)/100;
  const last = Math.round((total - base*2)*100)/100;
  return [base, base, last];
}

/* Repayment timing — corrected 9/23/26 per Jeff: Already Earned is deducted on
   the very next paycheck (principal plus the full applicable fee — fees are
   added to repayment, never withheld from what the consumer receives, per the
   9/25/26 revision brief). Borrowed Extra does NOT start on that same
   paycheck — it starts on the paycheck AFTER next, then continues for two
   more (3 installments total, principal only). */
function nextPayDate(){ return addDays(new Date(), 17); }
function bridgePayDates(){
  const payDate = nextPayDate();
  return [addDays(payDate,14), addDays(payDate,28), addDays(payDate,42)];
}
/* Row markup is a dot + a two-line "main" block (label/amount on top, date
   below) rather than one long single-line row — a single row of dot+label+
   date+amount was wrapping "Borrowed Extra payment 1 of 3" onto 2-3 lines at
   the phone's real ~300px width, which the revision brief's §5 mobile-polish
   pass flagged as exactly the kind of label-wrap/collision to avoid. */
function paySchedule(){
  const payDate = nextPayDate();
  const bDates = bridgePayDates();
  const m = money();
  function row(dotClass, label, date, amt){
    return '<div class="pay-schedule-row"><span class="ps-dot '+dotClass+'"></span><div class="ps-main"><div class="ps-top"><span class="ps-label">'+label+'</span><span class="ps-amt">$'+amt+'</span></div><div class="ps-date">'+date+'</div></div></div>';
  }
  let html = row('ps-earned', 'Already Earned', fmtDate(payDate), fmt(m.ewaDue));
  if(isCombo()){
    m.installments.forEach((amt,i)=>{
      html += row('ps-bridge', 'Borrowed Extra '+(i+1)+' of 3', fmtDate(bDates[i]), fmt2(amt));
    });
  }
  return html;
}

/* Clamp a percentage into [0,100] — used to position the amount track's
   marker and boundary tick. */
function clampPct(v){ return Math.max(0, Math.min(100, v)); }

function infoIcon(key){ return '<button type="button" class="info-icon-btn" data-action="info-'+key+'" aria-label="More info">'+SVG_INFO_MINI+'</button>'; }
function infoContent(key){
  const combo = isCombo();
  if(key === 'ewa') return { title:'Already Earned', body:"This is money you've already earned this pay period. Sarf advances it to you now, and it's paid back automatically from your next paycheck. Prototype notice: how this advance is classified is still under Sarf legal and compliance review. This description is illustrative and is not the agreement." };
  if(key === 'bridge') return { title:'Borrowed Extra', body:"If you ask for more than you've earned so far this pay period, Sarf covers the difference with Borrowed Extra — a 0% loan, no interest, ever. It's split into 3 equal payments, starting the paycheck after your Already Earned amount is repaid." };
  if(key === 'fee') return { title:'Verification fee', body: combo
    ? "A flat Financial Assessment fee that covers verifying your employer and income for both your Already Earned advance and your Borrowed Extra. It is deducted from the amount you receive."
    : "A flat Financial Assessment fee that covers verifying your employer and income for your Already Earned advance. It is deducted from the amount you receive." };
  return { title:'', body:'' };
}

const REASON_MSG = {
  TENURE_UNDER_1YR: "You haven't been at your current job long enough yet.",
  INSUFFICIENT_HISTORY: "We don't have enough pay history yet to make a decision.",
  PAY_CADENCE_GAP: "Your recent pay history has a gap we couldn't account for.",
  BELOW_MIN_AMOUNT: "Based on your income, we can't responsibly offer a loan right now."
};
const CONTEXT_LABEL = { payroll:'payroll' };
const PROVIDERS = [
  { name:'ADP', initials:'AD', color:'#D0271D' },
  { name:'Workday', initials:'WD', color:'#1662F1' },
  { name:'Gusto', initials:'GU', color:'#F45D48' },
  { name:'Paychex', initials:'PX', color:'#00A651' },
  { name:'Rippling', initials:'RP', color:'#6C5CE7' },
];
/* Plaid bank-search mock — same pattern as PROVIDERS/Pinwheel above. There's no
   per-bank *connection-failure* path wired up here (Jeff's call, 9/25/26), so
   this list has no corresponding entry in RETRY_TARGET/CONTEXT_LABEL — a failed
   bank *connection* isn't simulated the way payroll's is. There IS a reviewer-
   triggered Borrowed Extra *decline* (an underwriting outcome, not a connection
   failure) from Plaid — Sign In, added 9/25/26 — see 'borrowed-extra-decline'. */
const BANKS = [
  { name:'Chase', initials:'CH', color:'#117ACA' },
  { name:'Bank of America', initials:'BA', color:'#012169' },
  { name:'Wells Fargo', initials:'WF', color:'#D71E2B' },
  { name:'Citibank', initials:'CI', color:'#003B70' },
  { name:'Capital One', initials:'CO', color:'#004977' },
];
const RETRY_TARGET = { payroll:'payroll-vendor' };


/* =========================================================================
   SMALL SHARED MARKUP HELPERS
========================================================================= */
function trustLine(text){
  return '<div class="trust-line"><svg width="11" height="13" viewBox="0 0 11 13" fill="none"><rect x="1" y="5.5" width="9" height="6.5" rx="1.3" stroke="currentColor" stroke-width="1.1"/><path d="M3 5.5V3.5C3 2.1 4.1 1 5.5 1C6.9 1 8 2.1 8 3.5V5.5" stroke="currentColor" stroke-width="1.1"/></svg>'+text+'</div>';
}
function iconRing(kind, svg){ return '<div class="icon-ring '+kind+'">'+svg+'</div>'; }
const SVG_X = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M6 6L18 18M18 6L6 18" stroke="#e0654f" stroke-width="2" stroke-linecap="round"/></svg>';
const SVG_INFO = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#FFB343" stroke-width="1.8"/><path d="M12 11V17M12 7.5V7.6" stroke="#FFB343" stroke-width="2" stroke-linecap="round"/></svg>';
const SVG_INFO_MINI = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 11V17M12 7.5V7.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const SVG_CHECK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#6fbf8b" stroke-width="1.8"/><path d="M8 12.5L10.7 15L16 9" stroke="#6fbf8b" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SVG_CHECK_MINI = '<svg width="9" height="9" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#6fbf8b" stroke-width="2"/><path d="M8 12.5L10.7 15L16 9" stroke="#6fbf8b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* small line icons for plain bullet lists (intro / payroll interstitial) */
const ICON_PERCENT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M19 5L5 19" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="7" cy="7" r="2.5" stroke="currentColor" stroke-width="2"/><circle cx="17" cy="17" r="2.5" stroke="currentColor" stroke-width="2"/></svg>';
const ICON_SHIELD = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 3L19 6V11C19 15.5 16 19 12 21C8 19 5 15.5 5 11V6L12 3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 12L11 14L15.5 9.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_DOLLAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M12 2V22" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M16.5 6.5C16.5 6.5 14.8 5 12 5C9.5 5 7.5 6.3 7.5 8.2C7.5 12 16.5 10.5 16.5 15C16.5 17 14.5 18.5 12 18.5C9.2 18.5 7.5 17 7.5 17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_DOC = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M6 3H14L19 8V21H6V3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M14 3V8H19" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 13H15M9 16.5H15" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
const ICON_LOGIN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M11 4H6C4.9 4 4 4.9 4 6V18C4 19.1 4.9 20 6 20H11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 8L19 12L15 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 12H9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_ANALYZE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" stroke-width="1.8"/><path d="M20 20L15.5 15.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_REPEAT = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none"><path d="M4 12C4 8 7 5 11 5H18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M15 2L18 5L15 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 12C20 16 17 19 13 19H6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M9 22L6 19L9 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_LOCK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M8 11V7a4 4 0 0 1 8 0v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function iconRow(svg, text){ return '<div class="icon-list-row"><span class="icon-wrap">'+svg+'</span><span>'+text+'</span></div>'; }
function iconList(rows){ return '<div class="icon-list">'+rows.join('')+'</div>'; }

function infoModal(){
  return '<div class="modal-overlay" id="info-modal" style="display:none;">'
    + '<div class="modal-card">'
    + '<h3 id="info-modal-title"></h3>'
    + '<p id="info-modal-body"></p>'
    + '<button class="btn-primary active" data-action="close-info-modal">Got it</button>'
    + '</div></div>';
}

function vendorScreen(opts){
  return '<div class="vendor-mode">'
    + '<h2 class="app-h1">'+opts.title+'</h2>'
    + '<p class="app-sub">'+opts.sub+'</p>'
    + (opts.body||'')
    + '<div class="spacer"></div>'
    + (opts.primaryLabel ? '<button class="vendor-btn" data-go="'+opts.primaryGo+'" data-params=\''+JSON.stringify(opts.primaryParams||{})+'\'>'+opts.primaryLabel+'</button>' : '')
    + (opts.failGo ? '<button class="vendor-fail-link" data-go="'+opts.failGo+'" data-params=\''+JSON.stringify(opts.failParams||{})+'\'>'+opts.failLabel+'</button>' : '')
    + '</div>';
}

/* =========================================================================
   SCREEN RENDER FUNCTIONS
========================================================================= */
const SCREENS = {

  welcome:(p)=> `
    <h2 class="app-h1">Don't wait for payday.</h2>
    <p class="app-sub" style="margin-bottom:6px;">Get up to $1,500 from your earned pay—and, if eligible, a little extra at 0% interest.<sup style="font-size:9px;">‡</sup></p>
    ${iconList([
      iconRow(ICON_DOLLAR, '<b>Borrow up to $1,500</b>'),
      iconRow(ICON_PERCENT, '<b>0% interest</b>'),
      iconRow(ICON_SHIELD, '<b>No Credit Checks ... ever</b>'),
    ])}
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="employed">See what you qualify for</button>
    <button class="btn-text" data-go="signin" data-params='{}'>Already a Sarf member? Sign in</button>
    <p class="form-footnote">‡ Funding times vary. Borrowing isn't free — fee details are shown when you review your offer.</p>
  `,

  signin:(p)=> `
    ${p.resume ? '<div class="field-error-banner" style="background:rgba(255,179,67,.10);border-color:rgba(255,179,67,.35);"><strong style="color:var(--gold-2);">Resuming your saved offer</strong><p>Sign in to pick up right where you left off — same amount, same split, same fee.</p></div>' : ''}
    <div class="field-error-banner" id="signin-error" style="display:none;">
      <strong>Incorrect email or password</strong>
      <p>Please double check your email and password and try again, or click "Forgot password?" to reset it.</p>
    </div>
    <h2 class="app-h1">Welcome back</h2>
    <p class="app-sub">Sign in to your Sarf account.</p>
    <div class="field"><input type="email" id="signin-email" /><label for="signin-email">Email address</label></div>
    <div class="field"><input type="password" id="signin-password" /><label for="signin-password">Password</label></div>
    <button class="btn-primary active" id="signin-continue" data-action="${p.resume ? 'signin-resume' : 'signin-submit'}">${p.resume ? 'Sign In &amp; Resume Offer' : 'Sign In'}</button>
    <button class="btn-text" style="text-align:left;padding-left:2px;">Forgot password?</button>
    <p style="text-align:center;font-size:11px;color:var(--text-faint);margin:16px 0;">or</p>
    <button class="btn-secondary" data-action="signin-google">Continue with Google</button>
    <button class="btn-secondary">Sign in with Apple?</button>
    <div class="spacer"></div>
    <button class="btn-text">New to Sarf? See what you qualify for</button>
  `,

  quota:(p)=> `
    <div class="modal-overlay">
      <div class="modal-card">
        <h3>We've hit today's lending limit</h3>
        <p>We're so glad you're here! We're just getting started, so we're keeping a close eye on how many loans we fund each day — and today's batch is already spoken for.</p>
        <p class="strong">Please check back tomorrow — we'll be ready for you.</p>
        <button class="btn-primary active" data-go="welcome" data-params='{"replace":true}'>Got it</button>
      </div>
    </div>
    <h2 class="app-h1">Access up to $1,500, subject to eligibility.</h2>
    <p class="app-sub">No credit pull, ever.</p>
  `,

  employed:(p)=> p.declined ? `
    ${iconRing('warn', SVG_X)}
    <div class="centered">
      <h2 class="app-h1">You're not eligible right now</h2>
      <p class="app-sub">You'll need a job with payroll income to qualify for Sarf.</p>
    </div>
    <div class="spacer"></div>
    <button class="btn-secondary" data-action="employed-reset">Got it</button>
  ` : `
    <h2 class="app-h1">First things first, are you currently working?</h2>
    <p class="app-sub">You'll need a job with payroll income. We'll securely verify your earnings.</p>
    <div class="options">
      <div class="option-card" data-action="employed-yes"><span class="label">Yes</span><div class="radio"></div></div>
      <div class="option-card" data-action="employed-no"><span class="label">No</span><div class="radio"></div></div>
    </div>
    <div class="spacer"></div>
    <button class="btn-primary" id="employed-continue">Continue</button>
  `,

  'loan-amount':(p)=> `
    <h2 class="app-h1">How much money do you need?</h2>
    <p class="app-sub">Choose between $200 and $1,500. Access your earned pay and, if eligible, borrow a little extra.</p>
    <div class="amt-field-wrap">
      <span class="amt-currency">$</span>
      <input type="number" inputmode="numeric" class="amt-input" id="loan-amt-input" placeholder="0" value="${STATE.requestedAmount != null ? STATE.requestedAmount : ''}" />
    </div>
    <p class="amt-field-error" id="loan-amt-error" style="display:none;">Enter an amount between $200 and $1,500.</p>
    <div class="amt-chip-grid" role="group" aria-label="Quick-select amount">
      ${AMOUNT_CHIPS.map(a=>`<button type="button" class="amt-chip${STATE.requestedAmount===a?' selected':''}" data-amt="${a}" aria-pressed="${STATE.requestedAmount===a?'true':'false'}">$${fmt(a)}</button>`).join('')}
    </div>
    <div class="spacer"></div>
    <button class="btn-primary" id="loan-amt-continue" data-go="yourinfo">Continue</button>
  `,

  yourinfo:(p)=> `
    <h2 class="app-h1">A few details about you</h2>
    <p class="app-sub">We'll use these to create your account and keep you updated.</p>
    <div class="field-row">
      <div class="field" id="wrap-first"><input type="text" id="f-first" /><label for="f-first">First name</label></div>
      <div class="field" id="wrap-last"><input type="text" id="f-last" /><label for="f-last">Last name</label></div>
    </div>
    <div class="field" id="wrap-email"><input type="email" id="f-email" value="${STATE.email||''}" /><label for="f-email">Email address</label></div>
    <div class="field" id="wrap-phone"><input type="tel" id="f-phone" value="${STATE.phone||''}" /><label for="f-phone">Mobile number</label></div>
    <p class="security-note">${ICON_LOCK}<span>Your information is securely encrypted</span></p>
    <label class="consent-row required-consent">
      <input type="checkbox" id="f-tos" />
      <span><b>Required.</b> I agree to Sarf's Terms of Service and Privacy Policy, and to receive communications from Sarf about my account, application and loan.</span>
    </label>
    <label class="consent-row">
      <input type="checkbox" id="f-mkt-combined" />
      <span>Yes, send me Sarf offers by text and email. Consent isn't required to get a loan. Message and data rates may apply. Reply STOP to opt out of texts; unsubscribe from emails anytime.</span>
    </label>
    <div class="spacer"></div>
    <button class="btn-primary" id="yourinfo-continue" data-go="verify">Continue</button>
  `,

  verify:(p)=> `
    <div class="field-error-banner" id="code-error" style="display:none;">
      <strong>Invalid code entered</strong>
      <p>Please enter the verification code we texted you or click "Resend code" to send you a new verification code.</p>
    </div>
    <h2 class="app-h1">Verify your code</h2>
    <p class="app-sub">Enter the 5-digit code we just texted to <b class="masked-phone">${maskPhone(STATE.phone)}</b>.</p>
    <div class="field"><input type="text" id="f-code" maxlength="5" inputmode="numeric" /><label for="f-code">5-digit code</label></div>
    <button class="btn-text" id="resend-link" style="text-align:left;padding-left:2px;">Resend code</button>
    <div class="spacer"></div>
    <button class="btn-primary" id="verify-continue" data-go="payroll-interstitial">Verify</button>
  `,

  'payroll-interstitial':(p)=> `
    <h2 class="app-h1">Connecting to your payroll</h2>
    ${iconList([
      iconRow(ICON_LOGIN, 'You sign into your payroll account'),
      iconRow(ICON_ANALYZE, 'Sarf uses your payroll data to determine your Already Earned amount'),
      iconRow(ICON_REPEAT, 'Repayment is set up automatically from your paycheck'),
    ])}
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="payroll-vendor">Continue</button>
    <p class="partner-note">In partnership with Pinwheel, Inc.</p>
  `,

  'payroll-vendor':(p)=> vendorScreen({
    vendor:'Pinwheel', title:'Find your employer', sub:'Search by payroll provider or employer to connect your account.',
    body:'<input type="text" class="vendor-search" id="provider-search" placeholder="Search by payroll provider or employer" />'
      + '<div id="provider-list">'
      + PROVIDERS.map(pr=>'<div class="vendor-card" data-name="'+pr.name.toLowerCase()+'" data-go="payroll-auth" data-params=\'{"provider":"'+pr.name+'"}\'><div class="vc-row"><div class="provider-badge" style="background:'+pr.color+';">'+pr.initials+'</div><span>'+pr.name+'<small>Sign in with your '+pr.name+' credentials</small></span></div></div>').join('')
      + '</div><p class="vendor-empty" id="provider-empty" style="display:none;">No providers match your search.</p>'
  }),

  'payroll-auth':(p)=> vendorScreen({
    vendor:'Pinwheel', title:'Log in to '+(p.provider||'your payroll provider'), sub:'Enter your '+(p.provider||'payroll')+' credentials to connect your account.',
    body:'<input type="text" class="vendor-field" placeholder="Username" />'
      + '<input type="password" class="vendor-field" placeholder="Password" />',
    primaryLabel:'Log In', primaryGo:'processing'
  }),

  'conn-failed':(p)=>{
    const ctx = p.context || 'payroll';
    return `
    ${iconRing('warn', SVG_X)}
    <div class="centered">
      <h2 class="app-h1">We couldn't connect your ${CONTEXT_LABEL[ctx]}</h2>
      <p class="app-sub">Something didn't go through on our end — connecting your payroll is what determines your Already Earned amount and sets up repayment, so we need a successful connection to continue.</p>
    </div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="${RETRY_TARGET[ctx]}">Try Again</button>
    <button class="btn-text" id="contact-support-toggle">Contact Support</button>
    <div class="demo-note" id="contact-support-panel" style="display:none;">Live chat isn't available in this preview build. In the full app, this connects you with a Sarf support specialist in real time.</div>
    `;
  },

  processing:(p)=> `
    <div class="centered">
      <div class="vendor-spinner" style="border-color:#2b2723;border-top-color:#FFB343;"></div>
      <h2 class="app-h1">Putting your offer together...</h2>
      <div class="proc-steps" id="processing-subtitles"></div>
    </div>
    <div class="spacer"></div>
  `,

  'offer-choice':(p)=> `
    <h2 class="app-h1">Need more than you've earned?</h2>
    <p class="app-sub">You've earned <b style="color:var(--text);">$${fmt(STATE.earnedSoFar)}</b>. You asked for <b style="color:var(--text);">$${fmt(STATE.requestedAmount)}</b>.</p>
    <p class="app-sub">Access your earned pay now, or check if you qualify for the extra <b style="color:var(--text);">$${fmt(Math.max(0, STATE.requestedAmount - STATE.earnedSoFar))}</b>.</p>
    <p class="app-sub" style="font-size:12px;">Borrowed Extra has 0% interest. Your Financial Assessment fee does not change because of it.</p>
    <div class="spacer"></div>
    <div class="btn-choice-row">
      <button class="btn-choice btn-choice-primary" data-action="offer-choice-cap">Earned pay only</button>
      <button class="btn-choice btn-choice-secondary" data-go="bank-interstitial">Check for extra</button>
    </div>
  `,

  'bank-interstitial':(p)=> `
    <h2 class="app-h1">Connecting to your bank account</h2>
    ${iconList([
      iconRow(ICON_LOGIN, 'You securely sign into your bank'),
      iconRow(ICON_ANALYZE, 'Sarf reviews your account to see if you qualify for Borrowed Extra'),
      iconRow(ICON_DOC, 'Borrowed Extra is 0% interest and adds no extra fee'),
    ])}
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="bank-vendor">Continue</button>
    <p class="partner-note">In partnership with Plaid, Inc.</p>
  `,

  'bank-vendor':(p)=> vendorScreen({
    vendor:'Plaid', title:'Find your bank', sub:'Search by bank name to connect your account.',
    body:'<input type="text" class="vendor-search" id="bank-search" placeholder="Search by bank name" />'
      + '<div id="bank-list">'
      + BANKS.map(b=>'<div class="vendor-card" data-name="'+b.name.toLowerCase()+'" data-go="bank-auth" data-params=\'{"bank":"'+b.name+'"}\'><div class="vc-row"><div class="provider-badge" style="background:'+b.color+';">'+b.initials+'</div><span>'+b.name+'<small>Sign in with your '+b.name+' credentials</small></span></div></div>').join('')
      + '</div><p class="vendor-empty" id="bank-empty" style="display:none;">No banks match your search.</p>',
  }),

  'bank-auth':(p)=> vendorScreen({
    vendor:'Plaid', title:'Log in to '+(p.bank||'your bank'), sub:'Enter your '+(p.bank||'online banking')+' credentials to connect your account.',
    body:'<input type="text" class="vendor-field" placeholder="Username" />'
      + '<input type="password" class="vendor-field" placeholder="Password" />',
    primaryLabel:'Log In', primaryGo:'processing-update'
  }),

  'borrowed-extra-decline':(p)=> `
    ${iconRing('info', SVG_INFO)}
    <div class="centered">
      <h2 class="app-h1">We can't offer Borrowed Extra right now</h2>
      <p class="app-sub">Your bank review didn't qualify for the extra amount you asked for. You can still access your earned pay.</p>
    </div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-action="borrowed-extra-decline-continue">See my $${fmt(STATE.earnedSoFar)} Already Earned offer</button>
    <button class="btn-secondary" data-go="welcome" data-params='{"replace":true}'>Return home</button>
  `,

  'processing-update':(p)=> `
    <div class="centered">
      <div class="vendor-spinner" style="border-color:#2b2723;border-top-color:#FFB343;"></div>
      <h2 class="app-h1">Updating your offer...</h2>
      <div class="proc-steps" id="processing-subtitles"></div>
    </div>
    <div class="spacer"></div>
  `,

  'no-offers':(p)=>{
    const reason = p.reason || 'TENURE_UNDER_1YR';
    return `
    ${iconRing('info', SVG_INFO)}
    <div class="centered">
      <h2 class="app-h1">We're not able to offer financing right now</h2>
      <p class="app-sub">${REASON_MSG[reason]}</p>
    </div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="welcome" data-params='{"replace":true}'>Return Home</button>
    `;
  },

  offer:(p)=> {
    /* STATE.ewaOnly caps the range at what's been earned (no Bridge zone to drag
       into) on the two paths that never went through Plaid: requested <= $1,000
       out of Generating Your Loan Offer, or "Just borrow the $1,000 I've earned"
       from the offer-choice screen. Coming from Updating Your Offer (post-Plaid),
       ewaOnly is false and the range is the normal $1,500 / $700-bridge-cap max. */
    const min = MIN_LOAN, max = STATE.ewaOnly ? STATE.earnedSoFar : maxOffer();
    const amt = Math.max(min, Math.min(STATE.requestedAmount, max));
    STATE.requestedAmount = amt;
    const combo = isCombo();
    const m = money();
    const f = m.fee;
    const earnedPct = clampPct(((STATE.earnedSoFar - min) / (max - min)) * 100);
    const valuePct = clampPct(((amt - min) / (max - min)) * 100);
    const hasBridgeZone = earnedPct > 0.5 && earnedPct < 99.5;
    let boundaryLabelStyle;
    if(earnedPct < 20) boundaryLabelStyle = 'left:calc('+earnedPct+'% + 5px); transform:translateX(0);';
    else if(earnedPct > 80) boundaryLabelStyle = 'left:calc('+earnedPct+'% - 5px); transform:translateX(-100%);';
    else boundaryLabelStyle = 'left:'+earnedPct+'%; transform:translateX(-50%);';
    const alreadyEarnedSub = hasBridgeZone ? ('$'+fmt(min)+' to $'+fmt(STATE.earnedSoFar)) : ('$'+fmt(min)+' to $'+fmt(max));
    const borrowedExtraSub = hasBridgeZone ? ('$'+fmt(STATE.earnedSoFar+1)+' to $'+fmt(max)) : '';
    return `
    ${infoModal()}
    <h2 class="app-h1">How much do you want?</h2>
    <p class="app-sub" style="margin:-10px 0 10px;" id="offer-eligible-line">You're eligible for up to $${fmt(max)}.</p>

    <div class="amt-field-wrap">
      <span class="amt-currency">$</span>
      <input type="number" inputmode="numeric" class="amt-input" id="amt-input" value="${amt}" />
    </div>

    <div class="track-block">
      <div class="amt-track" id="amt-track" style="background:linear-gradient(to right, var(--gold) 0%, var(--gold) ${earnedPct}%, var(--bridge-accent) ${earnedPct}%, var(--bridge-accent) 100%);">
        ${hasBridgeZone ? `<div class="amt-boundary-tick" style="left:${earnedPct}%;"></div>` : ''}
        <div class="amt-pointer-label" id="amt-pointer-label" style="left:${valuePct}%;">$${fmt(amt)}</div>
        <div class="amt-pointer ${amt > STATE.earnedSoFar ? 'in-bridge' : ''}" id="amt-pointer" style="left:${valuePct}%;"></div>
        <div class="amt-pointer-hit" id="amt-pointer-hit" style="left:${valuePct}%;"></div>
      </div>
      <div class="track-endpoints">
        <span>$${fmt(min)}</span>
        ${hasBridgeZone ? `<span class="track-boundary-label" style="${boundaryLabelStyle}">$${fmt(STATE.earnedSoFar)}</span>` : ''}
        <span>$${fmt(max)}</span>
      </div>
    </div>

    <div class="legend-row">
      <span class="legend-item">
        <span class="legend-dot legend-earned"></span>
        <span class="legend-text"><span class="legend-label">Already Earned</span><span class="legend-sub">${alreadyEarnedSub}</span></span>
      </span>
      ${!STATE.ewaOnly ? `<span class="legend-item" id="legend-bridge-item" style="${combo ? '' : 'display:none;'}">
        <span class="legend-dot legend-bridge"></span>
        <span class="legend-text"><span class="legend-label">Borrowed Extra</span>${borrowedExtraSub ? `<span class="legend-sub">${borrowedExtraSub}</span>` : ''}</span>
      </span>` : ''}
    </div>

    <div class="flat-rows" id="offer-math">
      <div class="flat-row"><span class="flat-label" style="color:var(--text);font-weight:700;">You receive</span><span class="flat-value" id="you-receive-amt" style="color:var(--green);font-size:18px;">$${fmt(m.received)}</span></div>
      <div class="flat-divider"></div>
      <div class="flat-row"><span class="flat-label">Already Earned ${infoIcon('ewa')}</span><span class="flat-value" id="split-ewa-amt">$${fmt(ewaAmt())}</span></div>
      ${!STATE.ewaOnly ? `<div class="flat-row" id="bridge-row-wrap" style="${combo ? '' : 'display:none;'}"><span class="flat-label">Borrowed Extra ${infoIcon('bridge')}</span><span class="flat-value" id="split-bridge-amt">$${fmt(bridgeAmt())}</span></div>` : ''}
      <div class="flat-divider"></div>
      <div class="flat-row"><span class="flat-label">Verification fee ${infoIcon('fee')}</span><span class="flat-value" id="fee-amt">$${f}</span></div>
      <p class="flat-row-subtext" id="fee-breakdown-note">Deducted from the amount you receive</p>
      <div class="flat-divider"></div>
      <div class="flat-row total"><span class="flat-label">Total repayment</span><span class="flat-value" id="total-deductions-amt">$${fmt(m.totalRepay)}</span></div>
    </div>
    <div class="pay-schedule" id="pay-schedule">${paySchedule()}</div>
    <div class="spacer"></div>
    <button class="btn-primary active" id="offer-continue" data-go="review">Continue</button>
    <button class="btn-secondary" id="save-offer-later" data-action="save-offer-later">Save and review later</button>
    ${trustLine('No credit pull.')}
  `;
  },

  review:(p)=> {
    const combo = isCombo();
    const m = money();
    const f = m.fee, ewa = m.ewa, bridge = m.bridge;
    const net = m.received;
    const payDate = nextPayDate();
    const bDates = bridgePayDates();
    const inst = m.installments;
    return `
    ${infoModal()}
    <h2 class="app-h1">Almost there, just review and sign</h2>
    <div class="offer-card" style="padding:2px 14px;">
      <div class="offer-row" style="padding:12px 0;">
        <div class="offer-row-head"><span class="offer-name">Already Earned ${infoIcon('ewa')}</span><span class="offer-amt">$${fmt(ewa)}</span></div>
      </div>
      <div class="offer-divider"></div>
      <div class="offer-row" style="padding:12px 0;">
        <div class="offer-row-head"><span class="offer-name">Borrowed Extra ${infoIcon('bridge')}</span><span class="offer-amt">$${fmt(bridge)}</span></div>
      </div>
      <div class="offer-divider"></div>
      <div class="offer-row" style="padding:12px 0 0;">
        <div class="offer-row-head"><span class="offer-name">Verification fee ${infoIcon('fee')}</span><span class="offer-amt">$${fmt(f)}</span></div>
      </div>
      <p class="flat-row-subtext" style="padding-bottom:8px;">Deducted from the amount you receive</p>
      <div class="offer-divider"></div>
      <div class="offer-row" style="padding:12px 0;">
        <div class="offer-row-head"><span class="offer-name">You Get</span><span class="offer-amt" style="color:var(--green);font-size:23px;">$${fmt(net)}</span></div>
      </div>
      <div class="total-row">
        <span class="offer-name">Total repayment</span>
        <span class="offer-amt" style="font-size:15px;">$${fmt(m.totalRepay)}</span>
      </div>
    </div>
    <div class="pay-schedule" style="margin-top:2px;">${paySchedule()}</div>
    <div class="contract-box" id="contract-box">
      <h4>${combo ? 'Sarf EWA &amp; 0% Bridge Loan Agreement' : 'Sarf EWA Loan Agreement'}</h4>
      <p>${combo
        ? `This agreement covers two loans disbursed together to your Sarf card: an Earned Wage Access advance and a 0% Bridge Loan.`
        : `This agreement covers the Earned Wage Access advance described above, disbursed to your Sarf card.`}</p>
      <h4>Earned Wage Access</h4>
      <p>This is an advance on wages you have already earned during your current pay period — it is not a loan. Sarf charges a flat Financial Assessment fee of $${fmt(f)} for this agreement${combo ? ', covering both loans below' : ''}. The fee is deducted from the amount advanced to you, so you will receive $${fmt(m.received)} on your Sarf card. Your Earned Wage Access advance of $${fmt(ewa)} will be deducted in a single transaction from your next paycheck, on ${fmtDate(payDate)}.</p>
      ${combo ? `
      <h4>0% Bridge Loan</h4>
      <p>The remaining $${fmt(bridge)} of what you requested is more than you've earned so far this pay period, so it's structured as a separate, interest-free Bridge Loan — no interest and no fee beyond the one above. It is repaid in 3 installments starting the paycheck after your Earned Wage Access is repaid — $${fmt2(inst[0])} on ${fmtDate(bDates[0])}, $${fmt2(inst[1])} on ${fmtDate(bDates[1])}, and $${fmt2(inst[2])} on ${fmtDate(bDates[2])} — automatically deducted from your following 3 paychecks.</p>
      ` : ''}
      <h4>Security &amp; Repayment</h4>
      <p>${combo ? 'Both loans above' : 'This loan'} will be repaid automatically via payroll deduction. No security interest is taken against any property. A late fee may apply if a scheduled deduction fails; there is no penalty for paying off early.</p>
      <p style="color:var(--text-faint);">— end of agreement —</p>
    </div>
    <p class="scroll-hint" id="scroll-hint">↓ scroll to the bottom to continue ↓</p>
    <p class="sig-line">By typing your full legal name below, you agree to the terms of this Loan Agreement dated ${new Date().toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}.</p>
    <div class="field filled"><input type="text" id="f-sig" /><label for="f-sig">Type your full legal name to sign</label></div>
    <div class="spacer"></div>
    <button class="btn-primary" id="sign-continue" data-go="payments-interstitial">Sign &amp; Continue</button>
  `;
  },

  'payments-interstitial':(p)=> `
    <div class="centered">
      <div class="vendor-spinner"></div>
      <h2 class="app-h1">Locking in auto pay</h2>
      <p class="app-sub">Auto pay keeps things simple — it's required to finalize your loan.</p>
    </div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="payments-vendor">Continue</button>
  `,

  'payments-vendor':(p)=> {
    const combo = isCombo();
    const m = money();
    const payDate = nextPayDate();
    const bDates = bridgePayDates();
    const inst = m.installments;
    let body = (combo ? '<p class="vendor-section-label">Already Earned</p>' : '')
      + '<div class="vendor-card" style="cursor:default;"><span>$'+fmt(m.ewaDue)+' deduction on '+fmtDate(payDate)+'<small>Your Already Earned advance</small></span></div>';
    if(combo){
      body += '<p class="vendor-section-label">Borrowed Extra</p>'
        + '<div class="vendor-card" style="cursor:default;"><span>$'+fmt2(inst[0])+' deduction on '+fmtDate(bDates[0])+'<small>Borrowed Extra payment 1 of 3</small></span></div>'
        + '<div class="vendor-card" style="cursor:default;"><span>$'+fmt2(inst[1])+' deduction on '+fmtDate(bDates[1])+'<small>Borrowed Extra payment 2 of 3</small></span></div>'
        + '<div class="vendor-card" style="cursor:default;"><span>$'+fmt2(inst[2])+' deduction on '+fmtDate(bDates[2])+'<small>Borrowed Extra payment 3 of 3</small></span></div>';
    }
    return vendorScreen({
      vendor:'Pinwheel', title:'Pay by Paycheck', sub: combo ? 'Confirm your repayment amounts' : 'Confirm your repayment amount',
      body,
      primaryLabel:'Continue (confirmed)', primaryGo:'allset'
    });
  },

  'payments-failure':(p)=> `
    ${iconRing('warn', SVG_X)}
    <div class="centered">
      <h2 class="app-h1">We couldn't set up your payments</h2>
      <p class="app-sub">Auto pay is how we deposit your funds and collect repayment automatically. You can try again now, or finish later — your offer will be waiting.</p>
    </div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="payments-vendor">Try Again</button>
    <button class="btn-text" data-go="payment-pending">Finish later</button>
  `,

  'payment-pending':(p)=> `
    ${iconRing('info', SVG_INFO)}
    <div class="pending-badge">PENDING</div>
    <div class="centered">
      <h2 class="app-h1">Your offer is saved</h2>
      <p class="app-sub">Finish setting up your payments before we can send your money.</p>
    </div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="payments-vendor">Finish setup</button>
    <button class="btn-text" data-go="welcome" data-params='{"replace":true}'>Return to account</button>
  `,

  allset:(p)=> {
    const combo = isCombo();
    const m = money();
    const payDate = nextPayDate();
    const bDates = bridgePayDates();
    return `
    ${iconRing('good', SVG_CHECK)}
    <div class="centered">
      <h2 class="app-h1">You're all set!</h2>
      <p class="app-sub">Here's your repayment details.</p>
    </div>
    <div class="stat-rows" style="margin-bottom:18px;">
      <div class="stat-row"><span>Already Earned</span><span class="stat-value">$${fmt(m.ewaDue)} on ${fmtDate(payDate)}</span></div>
      ${combo ? `<div class="stat-row"><span>Borrowed Extra</span><span class="stat-value">3 payments starting ${fmtDate(bDates[0])}</span></div>` : ''}
    </div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="congrats">Continue</button>
  `;
  },

  congrats:(p)=> {
    const m = money();
    const net = m.received;
    const first = (STATE.fullName || 'Sarf Member').split(' ')[0];
    const combo = isCombo();
    return `
    <div class="centered">
      <h2 class="app-h1">You did it, ${first}!</h2>
      <p class="app-sub">Your approved funds are on your Sarf card.</p>
      <div class="amount-display" style="margin:2px 0 14px;">$<span>${fmt(net)}</span></div>
      <p class="app-sub" style="margin-top:-10px;margin-bottom:16px;">has been loaded onto your Sarf card${combo ? ' — your Already Earned advance plus Borrowed Extra' : ''}.</p>
    </div>
    <div class="vcard">
      <div class="vcard-top"><span class="vcard-logo">SARF</span><div class="vcard-chip"></div></div>
      <div class="vcard-num" id="vcard-num">•••• •••• •••• 4471</div>
      <div class="vcard-bottom">
        <div>Card holder<b>${(STATE.fullName || 'Sarf Member').toUpperCase()}</b></div>
        <div>Expires<b id="vcard-exp">••/••</b></div>
        <div>CVV<b id="vcard-cvv">•••</b></div>
      </div>
    </div>
    <button class="btn-secondary" id="reveal-btn" style="margin-top:0;margin-bottom:14px;">Reveal card details</button>
    <div class="wallet-row">
      <div class="wallet-btn">+ Apple Wallet</div>
      <div class="wallet-btn">+ Google Wallet</div>
    </div>
    <p class="app-sub" style="margin-bottom:6px;">A physical card is on its way — arriving in 5–7 business days.</p>
    <p class="app-sub" style="margin:2px 0 4px;">Your loan details, upcoming payments and financial reports are all in your dashboard.</p>
    <button class="btn-primary active" data-action="congrats-to-dashboard" style="margin-top:6px;">Go to my dashboard</button>
    <div class="spacer"></div>
    <button class="btn-secondary" data-go="welcome" data-params='{"replace":true}'>Done — restart from Intro</button>
  `;
  },

  'offer-saved':(p)=> {
    if(!STATE.accountCreated){
      return `
      <div class="centered">
        <h2 class="app-h1">Account required</h2>
        <p class="app-sub">Saving and resuming an offer is available after your Sarf account is created — right after SMS verification.</p>
      </div>
      <div class="spacer"></div>
      <button class="btn-primary active" data-go="welcome" data-params='{"replace":true}'>Return home</button>
      `;
    }
    const so = STATE.savedOffer || snapshotOffer();
    return `
    ${iconRing('good', SVG_CHECK)}
    <div class="centered">
      <h2 class="app-h1">Your offer is saved</h2>
      <p class="app-sub">Come back anytime through your Sarf account to pick up right where you left off. When you're ready, we'll send a secure link through your Sarf application communications. <i>[Offer-expiration policy TBD — not yet approved.]</i></p>
    </div>
    <div class="offer-card" style="padding:2px 14px;">
      <div class="flat-rows" style="margin:0;">
        <div class="flat-row"><span class="flat-label" style="color:var(--text);font-weight:700;">You receive</span><span class="flat-value" style="color:var(--green);">$${fmt(so.receivedVal != null ? so.receivedVal : so.requestedAmount - so.feeVal)}</span></div>
        <div class="flat-divider"></div>
        <div class="flat-row"><span class="flat-label">Already Earned</span><span class="flat-value">$${fmt(so.ewaAmtVal)}</span></div>
        ${so.bridgeAmtVal>0 ? `<div class="flat-row"><span class="flat-label">Borrowed Extra</span><span class="flat-value">$${fmt(so.bridgeAmtVal)}</span></div>` : ''}
        <div class="flat-divider"></div>
        <div class="flat-row"><span class="flat-label">Verification fee</span><span class="flat-value">$${fmt(so.feeVal)}</span></div>
      </div>
    </div>
    <div class="spacer"></div>
    <button class="btn-secondary" data-go="loan-amount" data-params='{"replace":true}'>Start a new application</button>
    <button class="btn-primary active" data-go="signin" data-params='{"resume":true}'>Sign in and resume</button>
  `;
  },
};

/* =========================================================================
   ROUTER
========================================================================= */
let employedChoice = null;
let activeTimer = null;
let activeInterval = null;
function clearTimers(){
  if(activeTimer){ clearTimeout(activeTimer); activeTimer = null; }
  if(activeInterval){ clearInterval(activeInterval); activeInterval = null; }
}

function goCore(id, params){
  params = params || {};
  if(params.replace){ STATE.history = []; }
  else { STATE.history.push({ id: current, params: currentParams }); }
  current = id;
  currentParams = params;
  renderScreen();
}
function goBackCore(){
  if(STATE.history.length === 0) return;
  const prev = STATE.history.pop();
  current = prev.id;
  currentParams = prev.params;
  renderScreen();
}

function renderScreenCore(){
  employedChoice = null;
  clearTimers();
  const step = STEP_OF[current];
  const noBar = NO_BAR.has(current) || !step;

  document.getElementById('back-btn').classList.toggle('hidden', STATE.history.length === 0);
  document.getElementById('step-label').textContent = noBar ? '' : ('Step '+step+' of '+TOTAL_STEPS);
  document.getElementById('progress-track').style.display = noBar ? 'none' : 'block';
  document.getElementById('progress-fill').style.width = noBar ? '0%' : ((step/TOTAL_STEPS)*100)+'%';

  const body = document.getElementById('screen-body');
  body.scrollTop = 0;
  body.innerHTML = SCREENS[current] ? SCREENS[current](currentParams) : '<p>Screen not found: '+current+'</p>';
  mountExtra(current);


  updatePageScrollAffordance();
}

/* =========================================================================
   PAGE-LEVEL SCROLL AFFORDANCE
   Lives at the phone's bottom edge as a sibling of #screen-body (created
   once in init(), never touched by renderScreen()'s innerHTML swap), so it
   survives every screen change and overlays whatever content is currently
   scrolled into view — rather than being tied to any single element's own
   internal scrollbar. Corrected 9/26/26 per Jeff: on the Review & Sign
   screen the whole page scrolls (repayment summary -> pay schedule ->
   contract -> signature block), so the arrow needs to say "there's more of
   *this screen* below," not just "there's more contract text" (that's what
   the contract-box's own .scroll-hint below it still says). Only shown on
   screens listed in PAGE_SCROLL_SCREENS.
========================================================================= */
const PAGE_SCROLL_SCREENS = new Set(['review','account','loan-detail','income-report','expense-report','reports-landing']);
function setupPageScrollAffordance(){
  /* Scoped to the app root: an unscoped '.phone' query matches the HERO phone,
     which is first in the document, and would append this overlay there. */
  const phone = document.querySelector('#pv-app .phone');
  const body = document.getElementById('screen-body');
  if(!phone || !body) return;
  const el = document.createElement('div');
  el.className = 'page-scroll-affordance';
  el.id = 'page-scroll-affordance';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<div class="page-scroll-affordance-arrow"><svg viewBox="0 0 12 12" fill="none"><path d="M2 4.5L6 8.5L10 4.5" stroke="var(--gold)" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></div>';
  phone.appendChild(el);
  body.addEventListener('scroll', updatePageScrollAffordance);
}
function updatePageScrollAffordance(){
  const el = document.getElementById('page-scroll-affordance');
  const body = document.getElementById('screen-body');
  if(!el || !body) return;
  if(!PAGE_SCROLL_SCREENS.has(current)){ el.classList.remove('show'); return; }
  const hasMoreBelow = body.scrollHeight > body.clientHeight + 4
    && (body.scrollTop + body.clientHeight < body.scrollHeight - 4);
  el.classList.toggle('show', hasMoreBelow);
}

/* wires an info-modal's backdrop-click-to-dismiss — the modal itself opens
   via data-action="info-<key>" / "close-info-modal", routed through the
   single delegated click listener + handleAction() below, same as every
   other actionable element in this prototype. */
function wireInfoModalBackdrop(){
  const modal = document.getElementById('info-modal');
  if(!modal) return;
  modal.addEventListener('click', (e)=>{ if(e.target === modal) modal.style.display = 'none'; });
}

/* per-screen extra wiring after innerHTML is set */
/* Shared by both processing interstitials (Generating Your Loan Offer and
   Updating Your Offer) — ticks subtitles in one at a time, then fires onDone. */
function mountProcessingSteps(subtitles, onDone){
  const container = document.getElementById('processing-subtitles');
  function addStep(i){
    if(!container) return;
    const row = document.createElement('div');
    row.className = 'proc-step';
    row.innerHTML = '<span class="proc-check">'+SVG_CHECK_MINI+'</span><span>'+subtitles[i]+'</span>';
    container.appendChild(row);
  }
  addStep(0);
  let idx = 0;
  activeInterval = setInterval(()=>{
    idx++;
    if(idx < subtitles.length){ addStep(idx); }
    else { clearInterval(activeInterval); activeInterval = null; }
  }, 800);
  /* Approved timing: the prototype advanced after 15s with a status line every
     5s. Both are scaled down together so all three lines still play. */
  activeTimer = setTimeout(onDone, 2600);
}

function mountExtraCore(id){
  if(id === 'processing'){
    mountProcessingSteps(
      ['Pulling in your employer details', 'Mapping your pay cycle', 'Finalizing your offer'],
      ()=> {
        STATE.ewaOnly = STATE.requestedAmount <= STATE.earnedSoFar;
        go(STATE.ewaOnly ? 'offer' : 'offer-choice', {});
      }
    );
  }
  if(id === 'processing-update'){
    mountProcessingSteps(
      ['Pulling in your banking info', 'Evaluating your expenses', 'Finalizing your updated offer'],
      ()=> { STATE.ewaOnly = false; go('offer', {}); }
    );
  }
  if(id === 'loan-amount'){
    const input = document.getElementById('loan-amt-input'), err = document.getElementById('loan-amt-error'), cont = document.getElementById('loan-amt-continue');
    const chips = Array.from(document.querySelectorAll('#screen-body .amt-chip'));
    function syncChips(){
      const v = parseInt(input.value, 10);
      chips.forEach(chip=>{
        const match = !isNaN(v) && parseInt(chip.dataset.amt,10) === v;
        chip.classList.toggle('selected', match);
        chip.setAttribute('aria-pressed', match ? 'true' : 'false');
      });
    }
    function validate(){
      const v = parseInt(input.value, 10);
      const ok = !isNaN(v) && v >= MIN_LOAN && v <= LOAN_CAP;
      cont.classList.toggle('active', ok);
      err.style.display = (input.value.trim() !== '' && !ok) ? 'block' : 'none';
      STATE.requestedAmount = input.value.trim() === '' ? null : (isNaN(v) ? STATE.requestedAmount : v);
      syncChips();
    }
    input.addEventListener('input', validate);
    input.addEventListener('blur', validate);
    chips.forEach(chip=>{
      chip.addEventListener('click', ()=>{
        input.value = chip.dataset.amt;
        validate();
      });
    });
    validate();
  }
  if(id === 'bank-vendor'){
    const search = document.getElementById('bank-search');
    const list = document.getElementById('bank-list');
    const empty = document.getElementById('bank-empty');
    search.addEventListener('input', ()=>{
      const q = search.value.trim().toLowerCase();
      let visible = 0;
      list.querySelectorAll('.vendor-card').forEach(card=>{
        const match = card.dataset.name.includes(q);
        card.style.display = match ? 'flex' : 'none';
        if(match) visible++;
      });
      empty.style.display = visible === 0 ? 'block' : 'none';
    });
  }
  if(id === 'signin'){
    const email=document.getElementById('signin-email'), password=document.getElementById('signin-password');
    const errorBanner=document.getElementById('signin-error');
    [email,password].forEach(el=>{
      el.addEventListener('input', ()=>{ el.closest('.field').classList.toggle('filled', el.value.trim()!==''); errorBanner.style.display='none'; });
    });
  }
  if(id === 'payroll-vendor'){
    const search = document.getElementById('provider-search');
    const list = document.getElementById('provider-list');
    const empty = document.getElementById('provider-empty');
    search.addEventListener('input', ()=>{
      const q = search.value.trim().toLowerCase();
      let visible = 0;
      list.querySelectorAll('.vendor-card').forEach(card=>{
        const match = card.dataset.name.includes(q);
        card.style.display = match ? 'flex' : 'none';
        if(match) visible++;
      });
      empty.style.display = visible === 0 ? 'block' : 'none';
    });
  }
  if(id === 'yourinfo'){
    const first=document.getElementById('f-first'), last=document.getElementById('f-last'),
          email=document.getElementById('f-email'), phone=document.getElementById('f-phone'),
          tos=document.getElementById('f-tos'), mktCombined=document.getElementById('f-mkt-combined'),
          cont=document.getElementById('yourinfo-continue');
    /* Only the required ToS/essential-comms checkbox gates Continue — the
       single combined marketing opt-in is informational only and never
       factors in here, per the Prototype 6 brief §4. Contact details are
       captured into STATE as "pending verification" — nothing on this screen
       claims an account exists yet (that happens on a successful code in
       Verify Your Number). One checkbox now drives BOTH STATE.marketingText
       and STATE.marketingEmail together (checked = both true, unchecked =
       both false) — per the brief, this is a requested UX simplification,
       not a legal determination that one consent covers every channel; see
       the SPEC note on this screen for the compliance flag. */
    function validate(){
      const ok = first.value.trim() && last.value.trim() && email.value.trim() && phone.value.trim() && tos.checked;
      cont.classList.toggle('active', !!ok);
      STATE.fullName = (first.value.trim()+' '+last.value.trim()).trim();
      STATE.email = email.value.trim();
      STATE.phone = phone.value.trim();
    }
    [first,last,email,phone].forEach(el=>{
      el.addEventListener('input', ()=>{ el.closest('.field').classList.toggle('filled', el.value.trim()!==''); validate(); });
    });
    tos.addEventListener('change', validate);
    mktCombined.addEventListener('change', ()=>{ STATE.marketingText = mktCombined.checked; STATE.marketingEmail = mktCombined.checked; });
    mktCombined.checked = !!(STATE.marketingText && STATE.marketingEmail);
    validate();
  }
  if(id === 'conn-failed'){
    const toggle=document.getElementById('contact-support-toggle'), panel=document.getElementById('contact-support-panel');
    if(toggle && panel){
      toggle.addEventListener('click', ()=>{ panel.style.display = panel.style.display==='block' ? 'none' : 'block'; });
    }
  }
  if(id === 'verify'){
    const code=document.getElementById('f-code'), cont=document.getElementById('verify-continue'), resend=document.getElementById('resend-link');
    const codeError=document.getElementById('code-error');
    code.addEventListener('input', ()=>{ cont.classList.toggle('active', code.value.trim().length===5); codeError.style.display='none'; });
    resend.addEventListener('click', ()=>{ resend.textContent='Code sent!'; codeError.style.display='none'; });
  }
  if(id === 'offer'){
    const input = document.getElementById('amt-input');
    const track = document.getElementById('amt-track');
    const hit = document.getElementById('amt-pointer-hit');
    const pointer = document.getElementById('amt-pointer');
    const pointerLabel = document.getElementById('amt-pointer-label');
    const bridgeAmtEl = document.getElementById('split-bridge-amt'); // absent in Already-Earned-only mode
    const bridgeRowWrap = document.getElementById('bridge-row-wrap'); // absent in Already-Earned-only mode
    const legendBridgeItem = document.getElementById('legend-bridge-item'); // absent in Already-Earned-only mode
    const feeBreakdownNote = document.getElementById('fee-breakdown-note'); // absent in Already-Earned-only mode
    const youReceiveEl = document.getElementById('you-receive-amt');

    /* The consumer's max on this screen depends on how they got here — see the
       note on STATE.ewaOnly above SCREENS.offer. Every place below that used to
       call maxOffer() directly now goes through this, so a consumer capped to
       Already Earned can't type or drag their way past it. */
    function currentMax(){ return STATE.ewaOnly ? STATE.earnedSoFar : maxOffer(); }

    /* Live update while typing or dragging — touches only the DOM nodes that
       need to change, so the text input never loses focus/cursor and the
       drag stays smooth. The boundary tick/label and legend only depend on
       earnedSoFar (not the requested amount), so they don't need updating
       here — only a full renderScreen() (on blur or drag-end) recomputes those. */
    function liveUpdate(){
      const min = MIN_LOAN, max = currentMax();
      const amt = Math.max(min, Math.min(STATE.requestedAmount, max));
      const m = money();
      const f = m.fee;
      const combo = isCombo();
      const valuePct = clampPct(((amt - min) / (max - min)) * 100);

      pointer.style.left = valuePct + '%';
      pointerLabel.style.left = valuePct + '%';
      hit.style.left = valuePct + '%';
      pointerLabel.textContent = '$' + fmt(amt);
      pointer.classList.toggle('in-bridge', amt > STATE.earnedSoFar);
      if(document.activeElement !== input) input.value = amt;

      if(youReceiveEl) youReceiveEl.textContent = '$'+fmt(m.received);
      document.getElementById('split-ewa-amt').textContent = '$'+fmt(ewaAmt());
      /* Dropping a combined offer's amount to <= earned auto-converts it to
         Already Earned-only: hide (not remove) the Borrowed Extra row, legend
         item, and fee-breakdown note rather than rebuilding the DOM, so this
         stays safe to call from the input's blur handler (see the note on
         renderScreen() vs. liveUpdate() above). */
      if(bridgeRowWrap) bridgeRowWrap.style.display = combo ? '' : 'none';
      if(bridgeAmtEl) bridgeAmtEl.textContent = '$'+fmt(bridgeAmt());
      if(legendBridgeItem) legendBridgeItem.style.display = combo ? '' : 'none';
      if(feeBreakdownNote) feeBreakdownNote.style.display = '';
      document.getElementById('fee-amt').textContent = '$'+f;
      document.getElementById('total-deductions-amt').textContent = '$'+fmt(m.totalRepay);
      document.getElementById('pay-schedule').innerHTML = paySchedule();
    }

    input.addEventListener('input', ()=>{
      const v = parseInt(input.value,10);
      STATE.requestedAmount = input.value === '' ? STATE.requestedAmount : (isNaN(v) ? STATE.requestedAmount : v);
      liveUpdate();
    });
    input.addEventListener('blur', ()=>{
      const min = MIN_LOAN, max = currentMax();
      const v = parseInt(input.value,10);
      STATE.requestedAmount = isNaN(v) ? STATE.earnedSoFar : Math.max(min, Math.min(v, max));
      /* Deliberately a lightweight liveUpdate(), not a full renderScreen(), here.
         renderScreen() tears down and rebuilds #screen-body's DOM; if that happens
         synchronously during blur — which fires on mousedown, before mouseup/click —
         it can detach the element the user is mid-click on (e.g. the Continue button)
         before the click event fires, silently swallowing the click. Nothing this
         screen shows on blur (breakdown, pay schedule, pointer position) needs a full
         rebuild: the boundary tick/legend only depend on earnedSoFar, not the typed
         amount, so liveUpdate() alone keeps everything in sync. */
      liveUpdate();
    });
    input.addEventListener('keydown', (e)=>{ if(e.key === 'Enter') input.blur(); });

    let dragging = false;
    function pctFromClientX(clientX){
      const rect = track.getBoundingClientRect();
      return clampPct(((clientX - rect.left) / rect.width) * 100);
    }
    function amountFromPct(pct){
      const lo = MIN_LOAN, hi = currentMax();
      const raw = lo + (pct/100) * (hi-lo);
      return Math.max(lo, Math.min(Math.round(raw/5)*5, hi));
    }
    function handleDrag(clientX){
      STATE.requestedAmount = amountFromPct(pctFromClientX(clientX));
      liveUpdate();
    }
    hit.addEventListener('pointerdown', (e)=>{ dragging = true; hit.setPointerCapture(e.pointerId); handleDrag(e.clientX); });
    hit.addEventListener('pointermove', (e)=>{ if(dragging) handleDrag(e.clientX); });
    const endDrag = ()=>{ if(dragging){ dragging = false; renderScreen(); } };
    hit.addEventListener('pointerup', endDrag);
    hit.addEventListener('pointercancel', endDrag);

    wireInfoModalBackdrop();
  }
  if(id === 'review'){
    STATE.scrolledToBottom = false;
    const box=document.getElementById('contract-box'), hint=document.getElementById('scroll-hint'),
          sig=document.getElementById('f-sig'), cont=document.getElementById('sign-continue');
    function validate(){
      /* Preview gating: the agreement must be scrolled to the end and the
         signature field must not be empty. The prototype additionally required
         the typed name to match STATE.fullName exactly, which blocked reviewers
         who had not memorised the fixture name. */
      const signed = sig.value.trim() !== '';
      cont.classList.toggle('active', signed && STATE.scrolledToBottom);
    }
    box.addEventListener('scroll', ()=>{
      if(box.scrollTop + box.clientHeight >= box.scrollHeight - 4){
        STATE.scrolledToBottom = true; hint.classList.add('done');
        validate();
      }
    });
    sig.addEventListener('input', validate);
    validate();
    wireInfoModalBackdrop();
  }
  if(id === 'congrats'){
    const btn=document.getElementById('reveal-btn'), num=document.getElementById('vcard-num'),
          exp=document.getElementById('vcard-exp'), cvv=document.getElementById('vcard-cvv');
    STATE.revealed = false;
    btn.addEventListener('click', ()=>{
      STATE.revealed = !STATE.revealed;
      if(STATE.revealed){ num.textContent='4000 1218 3492 4471'; exp.textContent='09/29'; cvv.textContent='412'; btn.textContent='Hide card details'; }
      else { num.textContent='•••• •••• •••• 4471'; exp.textContent='••/••'; cvv.textContent='•••'; btn.textContent='Reveal card details'; }
    });
  }
}

function handleActionCore(action){
  if(action === 'employed-yes' || action === 'employed-no'){
    employedChoice = action === 'employed-yes' ? 'yes' : 'no';
    document.querySelectorAll('#screen-body .option-card').forEach(c=>{
      c.classList.toggle('selected', c.dataset.action === action);
    });
    const cont = document.getElementById('employed-continue');
    if(cont) cont.classList.add('active');
    return;
  }
  if(action === 'employed-reset'){
    currentParams = {}; employedChoice = null; renderScreen();
    return;
  }
  if(action === 'offer-choice-cap'){
    STATE.requestedAmount = STATE.earnedSoFar;
    STATE.ewaOnly = true;
    go('offer', {});
    return;
  }
  if(action === 'borrowed-extra-decline-continue'){
    STATE.borrowedExtraDeclined = true;
    STATE.requestedAmount = STATE.earnedSoFar;
    STATE.ewaOnly = true;
    go('offer', {});
    return;
  }
  if(action === 'save-offer-later'){
    STATE.savedOffer = snapshotOffer();
    go('offer-saved', {});
    return;
  }
  if(action === 'simulate-open-offer-link' || action === 'signin-resume'){
    resumeSavedOffer();
    return;
  }
  if(action === 'close-info-modal'){
    const modal = document.getElementById('info-modal');
    if(modal) modal.style.display = 'none';
    return;
  }
  if(action.indexOf('info-') === 0){
    const key = action.slice(5);
    const c = infoContent(key);
    const titleEl = document.getElementById('info-modal-title');
    const bodyEl = document.getElementById('info-modal-body');
    const modal = document.getElementById('info-modal');
    if(titleEl && bodyEl && modal){
      titleEl.textContent = c.title;
      bodyEl.textContent = c.body;
      modal.style.display = 'flex';
    }
    return;
  }
}

document.getElementById('screen-body').addEventListener('click', function(e){
  const btn = e.target.closest('button, .option-card, .vendor-card, .loan-card, .history-chip, .score-chip-row, .action-link-row, .dropdown-item, .profile-field, .report-card, .report-list-card, [data-go], [data-action]');
  if(!btn) return;
  if(btn.classList.contains('btn-primary') && !btn.classList.contains('active')) return;
  if(btn.id === 'employed-continue'){
    if(employedChoice === 'yes'){ go('loan-amount', {}); }
    else if(employedChoice === 'no'){ currentParams = { declined:true }; renderScreen(); }
    return;
  }
  /* Verify Your Number, on a successful code: this is the ONE place in the
     whole flow STATE.accountCreated flips to true (revision brief §3.5) —
     set right here, before the data-go navigation below fires, so it's
     already true by the time Transitioning to Pinwheel renders. */
  if(btn.id === 'verify-continue'){
    STATE.accountCreated = true;
    go(btn.dataset.go, btn.dataset.params ? JSON.parse(btn.dataset.params) : {});
    return;
  }
  if(btn.dataset.action){ handleAction(btn.dataset.action); return; }
  if(btn.dataset.go){ go(btn.dataset.go, btn.dataset.params ? JSON.parse(btn.dataset.params) : {}); return; }
});

document.getElementById('back-btn').addEventListener('click', goBack);

/* =========================================================================
   INIT
========================================================================= */
function initCore(){
  setupPageScrollAffordance();
  /* ── Development-only configuration, read from the query string ───────────
     Nothing below is reachable from the preview's UI: the investor-facing demo
     always starts at Welcome. These exist so QA can reach the failure, decline
     and fixture states without a simulator button on the phone.

       ?pvScreen=<id>        start on any screen (quota, conn-failed, no-offers,
                             payments-failure, borrowed-extra-decline, …)
       ?pvReason=<code>      decline reason for the no-offers screen
       ?pvScenario=<id>      run one of the reviewer fixtures (active-loan,
                             payment-attention, paid-off, income-only,
                             all-reports, extra-declined, returning-signin)
       ?pvEarned= ?pvAmount= ?pvFirst=0|1   drive the offer split and fee tier
       ?pvSim=1              re-expose the simulate controls for QA

     The prototype's own location.hash routing is deliberately not carried over.
     ──────────────────────────────────────────────────────────────────────── */
  var q=null; try{ q=new URLSearchParams(window.location.search); }catch(e){}
  if(q){
    var num=function(k){ var v=parseInt(q.get(k),10); return isNaN(v)?null:v; };
    var earned=num('pvEarned'); if(earned!==null) STATE.earnedSoFar=earned;
    var amount=num('pvAmount'); if(amount!==null) STATE.requestedAmount=amount;
    if(q.get('pvFirst')!==null) STATE.isFirstLoan = q.get('pvFirst')!=='0';
    if(q.get('pvSim')==='1') PV_DEV.sim=true;

    var scenario=q.get('pvScenario');
    if(scenario && SCENARIOS.some(function(s){return s.id===scenario;})){ runScenario(scenario); return; }

    var screen=q.get('pvScreen');
    if(screen && SCREENS[screen]){
      if(screen==='conn-failed') currentParams={context:'payroll'};
      var reason=q.get('pvReason');
      if(reason && REASON_MSG[reason]) currentParams={reason:reason};
      if(DASHBOARD_FAMILY.has(screen) || screen==='dashboard'){ applyDemoIdentity(); STATE.signedIn=true; markAllReportsReady(); }
      current=screen;
    }
  }
  renderScreen();
}


/* ===== additions.js ===== */


/* =========================================================================
   INTEGRATED BUILD — ADDITIONS
   Everything above this comment (in the assembled file) is the ported
   Application Flow script, byte-identical except 9 small surgical edits
   (see PLAN.md): five function renames to *Core (go, goBack, renderScreen,
   mountExtra, handleAction), the congrats CTA, the signin button wiring, the
   restart-btn's resetState->resetAllState call, and one click-delegation
   selector extension so the dashboard's existing div-based interactive
   markup (.loan-card, .history-chip, etc.) keeps working through the SAME
   generic data-go/data-action dispatch already in the file.

   Everything below is new. It layers dashboard + reports + sign-in +
   reviewer-scenario behavior on top of the untouched app-flow core purely
   by (a) defining new top-level functions with the SAME names as the *Core
   ones (go, goBack, renderScreen, mountExtra, handleAction) — JS hoists
   function declarations for the whole script, so every existing call site
   above automatically resolves to these wrappers regardless of file order —
   and (b) mutating the existing SCREENS/SPEC/MAP_GROUPS/NO_BAR objects
   in place (Object.assign / push / add), since `const` only locks the
   binding, not the object's contents.
========================================================================= */

/* -------------------------------------------------------------------------
   DEMO IDENTITY — reuses the app-flow's OWN existing fallback name
   ("Priya Shah", already the congrats screen's `STATE.fullName || 'Priya
   Shah'` default) rather than inventing a new one, so a reviewer jumping
   straight into a dashboard scenario sees the same name a live application
   would fall back to. Flagged in the delivered assumptions list.
------------------------------------------------------------------------- */
const DEMO_FIRST = 'Sarf', DEMO_LAST = 'Member';
const DEMO_EMAIL = 'member@example.com';
const DEMO_PHONE = '(555) 214-7788';
const DEMO_EMPLOYER = 'Meridian Logistics Group';
const DEMO_BANK_LABEL = 'Chase •••• 4821';

function applyDemoIdentity(){
  if(!STATE.fullName) STATE.fullName = DEMO_FIRST + ' ' + DEMO_LAST;
  if(!STATE.email) STATE.email = DEMO_EMAIL;
  if(!STATE.phone) STATE.phone = DEMO_PHONE;
  STATE.accountCreated = true;
}
function demoFirstName(){ return ((STATE.fullName || (DEMO_FIRST+' '+DEMO_LAST)).trim().split(/\s+/)[0]) || DEMO_FIRST; }
function demoLastName(){ const parts=(STATE.fullName||(DEMO_FIRST+' '+DEMO_LAST)).trim().split(/\s+/); return parts.slice(1).join(' ') || DEMO_LAST; }
function initialsOf(name){
  const parts = (name||'').trim().split(/\s+/);
  return (((parts[0]||'')[0]||'').toUpperCase() + ((parts[1]||'')[0]||'').toUpperCase()) || 'PS';
}

/* -------------------------------------------------------------------------
   REPORT FIXTURE — figures are verbatim from Sarf 03's PRD text (the
   companion "Demo Data & Flow Alignment" doc it names as the source of
   truth does not exist anywhere in the project — confirmed via search —
   so these explicit in-PRD figures are treated as the latest explicit
   product decision, per the brief's own instruction). Two dated sets:
   CURRENT (its date is stamped the first time a report actually becomes
   ready, so it always reads as "just generated") and PRIOR (a fixed
   illustrative set ~4 months back, always shown as history and never
   overwritten by a new application).
------------------------------------------------------------------------- */
const REPORT_CURRENT = {
  employer: DEMO_EMPLOYER,
  bankLabel: DEMO_BANK_LABEL,
  typicalPaycheck: 1850,
  conservativePaycheck: 1700,
  monthlyIncome: 3683.33,
  monthlyFixedBills: 1650,
  monthlyVariable: 850,
  monthlyExpenses: 2500,
  cashRemaining: 1183.33,
  fixedBreakdown: [ ['Rent',1250], ['Car loan',250], ['Cell phone',90], ['Garage / storage',60] ],
  variableBreakdown: [ ['Groceries / household',420], ['Gas / transport',180], ['Dining / shopping',250] ],
  paychecks: [], // filled in at init() from today's date, most-recent-first
  transactions: [
    ['Rent payment', -1250, 'ACH'],
    ['Whole Foods Market', -86.40, 'Card'],
    ['Shell Gas Station', -42.10, 'Card'],
    ['Car loan payment', -250, 'ACH'],
    ['Verizon Wireless', -90, 'ACH'],
    ['Target', -64.75, 'Card'],
  ],
};
const REPORT_PRIOR = {
  employer: DEMO_EMPLOYER,
  bankLabel: DEMO_BANK_LABEL,
  typicalPaycheck: 1500,
  conservativePaycheck: 1400,
  monthlyIncome: 3033.33,
  monthlyFixedBills: 1450,
  monthlyVariable: 750,
  monthlyExpenses: 2200,
  cashRemaining: 833.33,
  date: fmtDate(addDays(new Date(), -121)),
};

const PRIOR_LOAN = { id:'SF-20144', requestedAmount:300, ewaAmtVal:300, bridgeAmtVal:0, feeVal:10, combo:false,
  receivedVal:290, total:300, status:'paidoff', executedDateStr:'Jun 12, 2026', paymentDateStr:'Jun 29, 2026' };

/* -------------------------------------------------------------------------
   STATE ADDITIONS
------------------------------------------------------------------------- */
Object.assign(STATE, {
  signedIn:false,
  loanStatus:'none',        // 'none' | 'active' | 'delinquent' | 'paidoff'
  loanRecord:null,
  loanHistory:[],
  incomeReportReady:false,
  expenseReportReady:false,
  snapshotReportReady:false,
  reportSetDate:null,
  reportsCardDismissed:false,
  showPaymentSoon:false,
  payrollDisconnected:false,
  dropdownOpen:false,
  scenario:null,
  loanCounter:30001,
});

function resetAllState(){
  resetState();
  STATE.signedIn=false; STATE.loanStatus='none'; STATE.loanRecord=null; STATE.loanHistory=[];
  STATE.incomeReportReady=false; STATE.expenseReportReady=false; STATE.snapshotReportReady=false;
  STATE.reportSetDate=null;
  STATE.reportsCardDismissed=false; STATE.showPaymentSoon=false; STATE.payrollDisconnected=false;
  STATE.dropdownOpen=false; STATE.scenario=null; STATE.loanCounter=30001;
}

function nextLoanId(){ STATE.loanCounter += 1; return 'SF-'+STATE.loanCounter; }

/* Builds one loan record from whatever's currently in STATE.requestedAmount /
   earnedSoFar / isFirstLoan, using the SAME fee()/ewaAmt()/bridgeAmt()/
   isCombo() helpers the live application already relies on — one
   computation path for both a real click-through and a reviewer fixture. */
function buildLoanRecord(opts){
  opts = opts || {};
  const offsetDays = (opts.offsetDays != null) ? opts.offsetDays : 17;
  const payDate = addDays(new Date(), offsetDays);
  const bDates = [addDays(payDate,14), addDays(payDate,28), addDays(payDate,42)];
  const ewa = ewaAmt(), bridge = bridgeAmt(), f = fee(), combo = isCombo();
  return {
    id: opts.id || nextLoanId(),
    requestedAmount: STATE.requestedAmount,
    ewaAmtVal: ewa, bridgeAmtVal: bridge, feeVal: f, combo: combo,
    receivedVal: ewa + bridge - f,
    total: ewa + bridge,
    status: opts.status || 'active',
    executedDateStr: fmtDate(addDays(payDate, -17)),
    paymentDateStr: fmtDate(payDate),
    bridgeDatesStr: bDates.map(fmtDate),
    overdueDays: opts.overdueDays || 0,
  };
}

/* -------------------------------------------------------------------------
   TOAST (ported from the Dashboard prototype — same pattern, new element)
------------------------------------------------------------------------- */
let toastTimer = null;
function showToast(msg){
  const body = document.getElementById('screen-body');
  if(!body) return;
  let el = document.getElementById('toast-el');
  if(el) el.remove();
  el = document.createElement('div');
  el.className = 'toast'; el.id = 'toast-el';
  el.innerHTML = SVG_CHECK_MINI + '<span>'+msg+'</span>';
  body.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>{ if(el) el.remove(); }, 2800);
}

const SVG_WARN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="#e0654f" stroke-width="1.8"/><path d="M12 8V13.5M12 16.5V16.6" stroke="#e0654f" stroke-width="2" stroke-linecap="round"/></svg>';
const SVG_PENCIL = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M4 20L4.7 16.6L16.6 4.7C17.4 3.9 18.6 3.9 19.3 4.7L19.3 4.7C20.1 5.5 20.1 6.7 19.3 7.5L7.4 19.3L4 20Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>';
const SVG_ARROW = '<svg class="score-chip-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none"><path d="M9 6L15 12L9 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* -------------------------------------------------------------------------
   SMALL SHARED MARKUP HELPERS (dashboard/reports)
------------------------------------------------------------------------- */
function statusPill(status){
  const key = status.toLowerCase().replace(/\s/g,'');
  return '<span class="status-pill '+key+'">'+status+'</span>';
}
function scoreBand(score){
  if(score>=75) return 'Excellent';
  if(score>=50) return 'Good';
  if(score>=25) return 'Building';
  if(score>=1) return 'Poor';
  return 'Not yet available';
}
const SARF_SCORE = 74; // Good (50-74) — reused as-is from the existing Dashboard prototype fixture
function scoreChip(){
  return '<div class="score-chip-row" data-go="sarf-score-detail">'
    + '<div class="score-chip-left"><div class="score-mini-ring" style="--pct:'+(SARF_SCORE/100)+'"><span>'+SARF_SCORE+'</span></div>'
    + '<span class="score-chip-label">Your Sarf Score: <b>'+SARF_SCORE+' &middot; '+scoreBand(SARF_SCORE)+'</b></span></div>'
    + SVG_ARROW + '</div>';
}
function loanCardHTML(loan){
  const isDelinq = loan.status === 'delinquent';
  const isPaid = loan.status === 'paidoff';
  const statusLabel = isPaid ? 'Paid off' : (isDelinq ? 'Payment needs attention' : 'Active');
  return '<div class="loan-card" data-go="loan-detail" data-params=\'{"loanId":"'+loan.id+'"}\'>'
    + '<div class="loan-card-top">'+statusPill(statusLabel)+'<span class="loan-card-id">#'+loan.id+'</span></div>'
    + '<div class="loan-amount-row"><span class="lar-label">'+(isPaid?'Total repaid':'Total to repay')+'</span><span class="lar-value gold">$'+fmt(loan.total)+'</span></div>'
    + (loan.combo
        ? '<div class="loan-amount-row"><span class="lar-label">Already Earned + Borrowed Extra</span><span class="lar-value">$'+fmt(loan.ewaAmtVal)+' + $'+fmt(loan.bridgeAmtVal)+'</span></div>'
        : '<div class="loan-amount-row"><span class="lar-label">Verification fee</span><span class="lar-value">$'+fmt(loan.feeVal)+'</span></div>')
    + '<div class="loan-amount-row"><span class="lar-label">'+(isPaid?'Payoff date':(isDelinq?'Payment due':(loan.combo?'Next payment':'Next payment')))+'</span><span class="lar-value'+(isDelinq?' warn':'')+'">'+loan.paymentDateStr+(isDelinq?' ('+loan.overdueDays+'d overdue)':'')+(loan.combo && !isPaid && !isDelinq ? ' + 3 more' : '')+'</span></div>'
    + '<div class="loan-card-foot">View full loan detail &rarr;</div>'
    + '</div>';
}
function historyStrip(loans){
  if(!loans || !loans.length) return '';
  return '<p class="history-label">Loan history</p><div class="history-scroll">'
    + loans.map(l=>'<div class="history-chip" data-go="loan-detail" data-params=\'{"loanId":"'+l.id+'"}\'>Paid off &middot; <b>$'+fmt(l.total)+'</b> &middot; '+l.paymentDateStr+'</div>').join('')
    + '</div>';
}
function reportsReadyTopCard(){
  if(!STATE.incomeReportReady || STATE.reportsCardDismissed) return '';
  const label = (STATE.expenseReportReady && STATE.snapshotReportReady) ? 'Your financial reports are ready' : 'Your income report is ready';
  return '<div class="msg-banner good"><span class="mb-icon">'+SVG_CHECK+'</span><div class="mb-body">'
    + '<p class="mb-title">'+label+'</p>'
    + '<div class="mb-cta" data-go="reports-landing">View reports &rarr;</div>'
    + '</div><button class="ib-x" data-action="dismiss-reports-card" aria-label="Dismiss" type="button">&times;</button></div>';
}
function reportsPreviewCard(){
  if(!STATE.incomeReportReady) return '';
  if(STATE.expenseReportReady && STATE.snapshotReportReady){
    return '<div class="card" style="cursor:pointer;" data-go="reports-landing">'
      + '<h4>Your financial reports</h4>'
      + '<div class="snapshot-mini-row">'
      + '<div><span class="smr-label">Take-home</span><span class="smr-val">$'+fmt2(REPORT_CURRENT.monthlyIncome)+'</span></div>'
      + '<div><span class="smr-label">Expenses</span><span class="smr-val">$'+fmt2(REPORT_CURRENT.monthlyExpenses)+'</span></div>'
      + '<div><span class="smr-label">What may be left</span><span class="smr-val gold">$'+fmt2(REPORT_CURRENT.cashRemaining)+'</span></div>'
      + '</div><div class="loan-card-foot">View my financial reports &rarr;</div></div>';
  }
  return '<div class="card" style="cursor:pointer;" data-go="reports-landing">'
    + '<h4>Your income report</h4>'
    + '<p class="app-sub" style="margin:0 0 4px;">Typical take-home paycheck: <b style="color:var(--text,#F5F1EA);">$'+fmt(REPORT_CURRENT.typicalPaycheck)+'</b></p>'
    + '<div class="loan-card-foot">View my income report &rarr;</div></div>';
}

const OOS_MESSAGES = {
  'oos-payoff-letter':'Generates a payoff letter — proposed backend, not built for this prototype pass.',
  'oos-signed-agreement':'Opens the signed EWA agreement — same contract shown on Loan Detail.',
  'oos-change-password':'Change Password — proposed backend, not yet team-confirmed.',
  'oos-2fa':'Manage Two-Factor Authentication — proposed backend, not yet team-confirmed.',
  'oos-privacy':'Opens the current Privacy Policy — placeholder for this pass.',
  'oos-terms':'Opens the current Terms of Use — placeholder for this pass.',
  'oos-econsent':'Opens the current Electronic Communication Consent — placeholder for this pass.',
  'oos-payments-topnav':'Payments (Top Nav) is out of scope for this prototype pass.',
  'oos-comms':'Communication Settings is out of scope for this prototype pass.',
  'oos-download-agreement':'Downloads a PDF of this agreement — not wired for this pass.',
  'oos-export-report':'Exports this report as a PDF — not wired for this pass.',
};

/* -------------------------------------------------------------------------
   NEW SCREENS
------------------------------------------------------------------------- */
function currentLoanOrHistory(){
  return { current: STATE.loanRecord, history: STATE.loanHistory || [] };
}

const DASH_SCREENS = {

  dashboard:(p)=>{
    const first = demoFirstName();
    const loan = STATE.loanRecord;
    const status = STATE.loanStatus;
    let body = `<p class="app-h1" style="margin-bottom:14px;">Hi, ${first}</p>${scoreChip()}${reportsReadyTopCard()}`;

    if(status === 'delinquent' && loan){
      body += `
      <div class="msg-banner warn">
        <span class="mb-icon">${SVG_WARN}</span>
        <div class="mb-body">
          <p class="mb-title">We couldn't collect your scheduled payment</p>
          <p class="mb-text">A scheduled payment was unsuccessful. Review your repayment details.</p>
          <div class="mb-cta" data-go="resolve">Review payment issue &rarr;</div>
        </div>
      </div>`;
    }

    body += `
      <div class="quick-pills">
        <div class="quick-pill" data-action="oos-payments-topnav">Payments</div>
        <div class="quick-pill gold" data-action="${status==='paidoff' ? 'new-loan-paidoff' : 'new-loan-active'}">+ Get another loan</div>
      </div>`;

    if(status === 'active' || status === 'delinquent'){
      body += loanCardHTML(loan);
      if(status === 'active'){
        if(STATE.showPaymentSoon){
          body += `<div class="msg-banner info"><span class="mb-icon">${SVG_CHECK}</span><div class="mb-body"><p class="mb-title">Your payment is coming up</p><p class="mb-text">$${fmt(loan.total)} will be deducted on ${loan.paymentDateStr}.</p></div></div>`;
        }
      }
    } else if(status === 'paidoff' && loan){
      body += loanCardHTML(loan);
      body += `<div class="link-row">
        <button class="btn-text" data-action="oos-payoff-letter">View payoff letter</button>
        <button class="btn-text" data-action="oos-signed-agreement">View signed agreement</button>
      </div>`;
      if(!STATE.payrollDisconnected){
        body += `<div class="action-item"><span class="ai-text">Disconnect Pay by Paycheck — your loan is paid off, so this is no longer needed.</span><button class="ai-btn" data-action="disconnect-payroll" type="button">Disconnect</button></div>`;
      } else {
        body += `<div class="msg-banner good"><span class="mb-icon">${SVG_CHECK}</span><div class="mb-body"><p class="mb-title">Payroll deduction disconnected</p><p class="mb-text">You can reconnect any time from Your account.</p></div></div>`;
      }
    } else {
      body += `<div class="card"><h4>No loan right now</h4><p class="app-sub" style="margin:0;">You're verified with Sarf. When you're ready, tap "Get another loan" above to see what you qualify for.</p></div>`;
    }

    body += reportsPreviewCard();
    body += historyStrip(STATE.loanHistory);
    body += `<div class="spacer"></div><button class="btn-text" data-go="account" style="padding-left:2px;">Your account</button>`;
    return body;
  },

  'loan-detail':(p)=>{
    const all = [STATE.loanRecord].concat(STATE.loanHistory||[]).filter(Boolean);
    const loan = all.find(l=>l.id===p.loanId) || STATE.loanRecord || PRIOR_LOAN;
    const isPaid = loan.status === 'paidoff';
    const isDelinq = loan.status === 'delinquent';
    return `
    <h2 class="app-h1">Loan #${loan.id}</h2>
    ${statusPill(isPaid?'Paid off':(isDelinq?'Payment needs attention':'Active'))}
    <div class="card" style="margin-top:12px;">
      <h4>Loan summary</h4>
      <div class="detail-row"><span class="dr-label">Amount received</span><span class="dr-value">$${fmt(loan.receivedVal != null ? loan.receivedVal : loan.requestedAmount - loan.feeVal)}</span></div>
      ${loan.combo ? `
      <div class="detail-row"><span class="dr-label">Already Earned</span><span class="dr-value">$${fmt(loan.ewaAmtVal)}</span></div>
      <div class="detail-row"><span class="dr-label">Borrowed Extra</span><span class="dr-value">$${fmt(loan.bridgeAmtVal)}</span></div>` : ''}
      <div class="detail-row"><span class="dr-label">Verification fee</span><span class="dr-value">$${fmt(loan.feeVal)}</span></div>
      <div class="detail-row"><span class="dr-label">Total repayment</span><span class="dr-value gold">$${fmt(loan.total)}</span></div>
      <div class="detail-row"><span class="dr-label">Date executed</span><span class="dr-value">${loan.executedDateStr}</span></div>
    </div>
    <div class="card">
      <h4>Payment schedule</h4>
      <div class="detail-row"><span class="dr-label">Already Earned deduction</span><span class="dr-value${isDelinq?' warn':''}">${loan.paymentDateStr}${isDelinq?' ('+loan.overdueDays+'d overdue)':''}</span></div>
      ${loan.combo ? (loan.bridgeDatesStr||[]).map((d,i)=>`<div class="detail-row"><span class="dr-label">Borrowed Extra ${i+1} of 3</span><span class="dr-value">${d}</span></div>`).join('') : ''}
      ${isDelinq ? `<div class="detail-row"><span class="dr-label">Status</span><span class="dr-value warn">Payment needs attention</span></div>` : ''}
    </div>
    <div class="card">
      <h4>Payroll connection</h4>
      <div class="detail-row"><span class="dr-label">Provider</span><span class="dr-value">${PROVIDERS[0].name} &mdash; Connected</span></div>
      <div class="detail-row"><span class="dr-label">Last verified</span><span class="dr-value">${loan.executedDateStr}</span></div>
    </div>
    <p class="app-sub" style="margin:2px 0 8px;">Signed EWA Loan Agreement</p>
    <div class="contract-box" style="height:150px;">
      <h4>Sarf EWA Loan Agreement</h4>
      <p>This agreement covers the Earned Wage Access advance described above, disbursed to your Sarf card.</p>
      <h4>Earned Wage Access</h4>
      <p>This is an advance on wages you have already earned — it is not a loan. Sarf charged a flat Financial Assessment fee of $${fmt(loan.feeVal)} for this advance${loan.combo ? ', which also covers your Borrowed Extra amount' : ''}. The fee was deducted from the amount advanced, so you received $${fmt(loan.receivedVal != null ? loan.receivedVal : loan.requestedAmount - loan.feeVal)} on your Sarf card; the amount owed &mdash; $${fmt(loan.total)} &mdash; ${isPaid ? 'was deducted from your paycheck.' : 'will be deducted from your paycheck as scheduled above.'}</p>
      <p style="color:var(--text-faint);">&mdash; end of agreement &mdash;</p>
    </div>
    <button class="btn-secondary" data-action="oos-download-agreement" type="button">Download signed agreement</button>
  `; },

  resolve:(p)=>{
    const loan = STATE.loanRecord;
    return `
    <div class="icon-ring warn">${SVG_WARN.replace('18" height="18"','26" height="26"')}</div>
    <div class="centered">
      <h2 class="app-h1">We didn't receive your last payment</h2>
      <p class="app-sub">Sometimes it takes an extra day or two to post — check with your payroll provider, or reconnect below.</p>
    </div>
    <div class="detail-row"><span class="dr-label">Amount due</span><span class="dr-value warn">$${fmt(loan.total)}</span></div>
    <div class="detail-row"><span class="dr-label">Status</span><span class="dr-value warn">Payment needs attention</span></div>
    <div class="detail-row"><span class="dr-label">Original due date</span><span class="dr-value">${loan.paymentDateStr}</span></div>
    <div class="spacer"></div>
    <button class="btn-primary active" data-go="reconnect" data-params='{"returnTo":"dashboard","fromDelinquent":true}'>Reconnect your payroll</button>
  `; },

  reconnect:(p)=>{
    const selected = p.selectedProvider;
    const provider = PROVIDERS.find(pr=>pr.name===selected);
    const loan = STATE.loanRecord;
    return `
    <div class="vendor-mode">
      <h2 class="app-h1">Reconnect your payroll</h2>
      <p class="app-sub">We need to reconnect to your payroll to keep your loan payments on track. It only takes a minute.</p>
      ${PROVIDERS.map(pr=>'<div class="vendor-card '+(selected===pr.name?'selected':'')+'" data-action="select-provider:'+pr.name+'"><div class="vc-row"><div class="provider-badge" style="background:'+pr.color+';">'+pr.initials+'</div><span>'+pr.name+'<small>Sign in with your '+pr.name+' credentials</small></span></div></div>').join('')}
      ${provider ? `
        <div class="vendor-confirm-card" style="background:#fff;border:1px solid #e2ded4;border-radius:14px;padding:16px;margin-top:6px;">
          <h4 style="font-size:13px;margin:0 0 10px;color:#1c1a17;">Confirm your payment</h4>
          <div class="vc-detail-row" style="display:flex;justify-content:space-between;padding:6px 0;font-size:12.5px;color:#6b6355;"><span>Provider</span><b style="color:#1c1a17;">${provider.name} &mdash; Connected</b></div>
          <div class="vc-detail-row" style="display:flex;justify-content:space-between;padding:6px 0;font-size:12.5px;color:#6b6355;"><span>Deduction amount</span><b style="color:#1c1a17;">$${fmt(loan ? loan.total : 0)}</b></div>
          <div class="vc-detail-row" style="display:flex;justify-content:space-between;padding:6px 0;font-size:12.5px;color:#6b6355;"><span>Schedule</span><b style="color:#1c1a17;">Next paycheck</b></div>
          <button class="vendor-btn" data-action="confirm-reconnect" type="button">Confirm &amp; reconnect</button>
        </div>
        <p class="vendor-note">By selecting "Confirm &amp; reconnect," you agree to Pinwheel's Terms of Service &amp; Privacy Policy.</p>
      ` : `<p class="vendor-note">Powered by Pinwheel</p>`}
    </div>
  `; },

  account:(p)=> `
    <h2 class="app-h1">Your account</h2>
    <div class="card">
      <div class="score-big-row">
        <div class="score-ring-lg" style="--pct:${SARF_SCORE/100}"><span>${SARF_SCORE}</span></div>
        <div><p class="score-tier">${scoreBand(SARF_SCORE)} standing</p><p class="score-blurb">Reflects your on-time payments and account history. Updates each time you repay a loan.</p></div>
      </div>
      <button class="btn-text" data-go="sarf-score-detail" style="padding:4px 0 0;">About your Sarf Score &rarr;</button>
    </div>
    <div class="card">
      <h4>Profile</h4>
      <div class="profile-field" data-field="first">
        <div><div class="pf-label">First name</div><div class="pf-value" data-value>${demoFirstName()}</div></div>
        <div class="pf-edit" data-action="edit-field-first">${SVG_PENCIL}</div>
      </div>
      <div class="profile-field" data-field="last">
        <div><div class="pf-label">Last name</div><div class="pf-value" data-value>${demoLastName()}</div></div>
        <div class="pf-edit" data-action="edit-field-last">${SVG_PENCIL}</div>
      </div>
      <div class="profile-field" data-field="email">
        <div><div class="pf-label">Email</div><div class="pf-value-row"><span class="pf-value" data-value>${STATE.email || DEMO_EMAIL}</span><span class="verified-chip">Confirmed</span></div></div>
        <div class="pf-edit" data-action="edit-field-email">${SVG_PENCIL}</div>
      </div>
      <div class="profile-field" data-field="phone">
        <div><div class="pf-label">Mobile</div><div class="pf-value-row"><span class="pf-value" data-value>${STATE.phone || DEMO_PHONE}</span><span class="verified-chip">Confirmed</span></div></div>
        <div class="pf-edit" data-action="edit-field-phone">${SVG_PENCIL}</div>
      </div>
    </div>
    <div class="card">
      <h4>Security</h4>
      <div class="action-link-row" data-action="oos-change-password">Change password<span class="arrow">${SVG_ARROW}</span></div>
      <div class="action-link-row" data-action="oos-2fa">Manage two-factor authentication<span class="arrow">${SVG_ARROW}</span></div>
    </div>
    <div class="card">
      <h4>Payroll &amp; payments</h4>
      <div class="detail-row"><span class="dr-label">Provider</span><span class="dr-value">${PROVIDERS[0].name} &mdash; Connected</span></div>
      <button class="btn-secondary" data-go="reconnect" data-params='{"returnTo":"account"}'>Change payroll provider</button>
    </div>
    <div class="card">
      <h4>Legal</h4>
      <div class="action-link-row" data-action="oos-privacy">Privacy Policy<span class="arrow">${SVG_ARROW}</span></div>
      <div class="action-link-row" data-action="oos-terms">Terms of Use<span class="arrow">${SVG_ARROW}</span></div>
      <div class="action-link-row" data-action="oos-econsent">Electronic Communication Consent<span class="arrow">${SVG_ARROW}</span></div>
    </div>
  `,

  'sarf-score-detail':(p)=> `
    <h2 class="app-h1">About your Sarf Score</h2>
    <div class="card">
      <div class="score-big-row">
        <div class="score-ring-lg" style="--pct:${SARF_SCORE/100}"><span>${SARF_SCORE}</span></div>
        <div><p class="score-tier">${SARF_SCORE} &middot; ${scoreBand(SARF_SCORE)}</p><p class="score-blurb">Your Sarf Score reflects your on-time payments and account history with Sarf. It updates each time you repay a loan.</p></div>
      </div>
      <p class="score-blurb" style="margin-top:10px;">Score bands are illustrative and not yet finalized.</p>
    </div>
    <p class="app-sub">Your Sarf Score is not a credit bureau score, and it isn't calculated the same way. It doesn't guarantee approval for a future loan or any specific offer amount &mdash; it's one way to see how your account history with Sarf is trending.</p>
    <div class="spacer"></div>
    <button class="btn-secondary" data-go="account">Back to your account</button>
  `,

  'reports-landing':(p)=>{
    const hasCurrent = STATE.incomeReportReady;
    let body = `<h2 class="app-h1">Your financial reports</h2>
      <p class="app-sub">See your income, spending and what may be left between paychecks.</p>`;
    if(!hasCurrent){
      body += `<div class="report-unavailable">You don't have any reports yet. Reports become available as soon as your income (and, if applicable, your bank) are verified.</div>`;
    } else {
      body += `<p class="report-set-label">Current report set &middot; ${STATE.reportSetDate || fmtDate(new Date())}</p>`;
      body += `<div class="report-list-card" data-go="income-report"><div class="rlc-top"><span class="rlc-title">Income Report</span><span class="rlc-date">Pinwheel</span></div><p class="rlc-sub">Typical take-home paycheck: $${fmt(REPORT_CURRENT.typicalPaycheck)}</p></div>`;
      if(STATE.expenseReportReady){
        body += `<div class="report-list-card" data-go="expense-report"><div class="rlc-top"><span class="rlc-title">Expense Report</span><span class="rlc-date">Plaid</span></div><p class="rlc-sub">Estimated monthly expenses: $${fmt(REPORT_CURRENT.monthlyExpenses)}</p></div>`;
      }
      if(STATE.snapshotReportReady){
        body += `<div class="report-list-card" data-go="financial-snapshot"><div class="rlc-top"><span class="rlc-title">Financial Snapshot</span><span class="rlc-date">Combined</span></div><p class="rlc-sub">What may be left each month: $${fmt2(REPORT_CURRENT.cashRemaining)}</p></div>`;
      }
    }
    body += `<p class="report-set-label">Prior report set &middot; ${REPORT_PRIOR.date}</p>`;
    body += `<div class="report-list-card" data-go="income-report" data-params='{"set":"prior"}'><div class="rlc-top"><span class="rlc-title">Income Report</span><span class="rlc-date">Pinwheel</span></div><p class="rlc-sub">Typical take-home paycheck: $${fmt(REPORT_PRIOR.typicalPaycheck)}</p></div>`;
    body += `<div class="report-list-card" data-go="expense-report" data-params='{"set":"prior"}'><div class="rlc-top"><span class="rlc-title">Expense Report</span><span class="rlc-date">Plaid</span></div><p class="rlc-sub">Estimated monthly expenses: $${fmt(REPORT_PRIOR.monthlyExpenses)}</p></div>`;
    body += `<div class="report-list-card" data-go="financial-snapshot" data-params='{"set":"prior"}'><div class="rlc-top"><span class="rlc-title">Financial Snapshot</span><span class="rlc-date">Combined</span></div><p class="rlc-sub">What may be left each month: $${fmt2(REPORT_PRIOR.cashRemaining)}</p></div>`;
    body += `<div class="spacer"></div><button class="btn-secondary" data-go="dashboard">Back to dashboard</button>`;
    return body;
  },

  'income-report':(p)=>{
    const isPrior = p.set === 'prior';
    const r = isPrior ? REPORT_PRIOR : REPORT_CURRENT;
    const paychecks = isPrior
      ? [ [fmtDate(addDays(new Date(),-121)), r.typicalPaycheck], [fmtDate(addDays(new Date(),-135)), r.conservativePaycheck], [fmtDate(addDays(new Date(),-149)), r.typicalPaycheck], [fmtDate(addDays(new Date(),-163)), r.typicalPaycheck] ]
      : REPORT_CURRENT.paychecks;
    return `
    <span class="prototype-tag">Prototype example</span>
    <h2 class="app-h1">Income Report</h2>
    <p class="app-sub">${isPrior ? 'Prior report set &middot; '+r.date : 'Report date &middot; '+(STATE.reportSetDate||fmtDate(new Date()))}</p>
    <div class="card">
      <h4>Employer &amp; pay cadence</h4>
      <div class="detail-row"><span class="dr-label">Employer</span><span class="dr-value">${r.employer}</span></div>
      <div class="detail-row"><span class="dr-label">Pay cadence</span><span class="dr-value">Biweekly</span></div>
      <div class="detail-row"><span class="dr-label">History coverage</span><span class="dr-value">6 months</span></div>
    </div>
    <div class="card">
      <h4>Take-home pay</h4>
      <div class="detail-row"><span class="dr-label">Typical take-home paycheck</span><span class="dr-value">$${fmt(r.typicalPaycheck)}</span></div>
      <div class="detail-row"><span class="dr-label">Conservative take-home paycheck</span><span class="dr-value">$${fmt(r.conservativePaycheck)}</span></div>
      <div class="detail-row"><span class="dr-label">Estimated conservative monthly take-home</span><span class="dr-value gold">$${fmt2(r.monthlyIncome)}</span></div>
    </div>
    ${!isPrior ? `<div class="card"><h4>Earned so far this pay period</h4><div class="detail-row"><span class="dr-label">Earned so far</span><span class="dr-value">$${fmt(STATE.earnedSoFar)}</span></div><p class="app-sub" style="margin:6px 0 0;font-size:11.5px;">This is only what you've earned so far this pay period &mdash; it is <b>not</b> a full paycheck.</p></div>` : ''}
    <div class="expandable" id="income-paychecks-exp">
      <div class="expandable-head" data-action="toggle-expand:income-paychecks-exp">Recent paychecks<span class="exp-arrow">${SVG_ARROW}</span></div>
      <div class="expandable-body">
        ${paychecks.map(([d,amt])=>`<div class="breakdown-line"><span>${d}</span><b>$${fmt(amt)}</b></div>`).join('')}
        <p class="limitation-note" style="border-top:none;margin-top:8px;padding-top:0;">Showing your most recent paychecks &mdash; not your full six-month history.</p>
      </div>
    </div>
    <p class="app-sub">Your take-home pay has stayed fairly consistent over the last two pay periods.</p>
    <p class="limitation-note">Based on payroll data from ${r.employer}. Doesn't include other income sources, bonuses, or overtime that may vary.</p>
    <div class="spacer"></div>
    <button class="btn-secondary" data-go="reports-landing">Back to my reports</button>
  `; },

  'expense-report':(p)=>{
    const isPrior = p.set === 'prior';
    const r = isPrior ? REPORT_PRIOR : REPORT_CURRENT;
    return `
    <span class="prototype-tag">Prototype example</span>
    <h2 class="app-h1">Expense Report</h2>
    <p class="app-sub">${isPrior ? 'Prior report set &middot; '+r.date : 'Report date &middot; '+(STATE.reportSetDate||fmtDate(new Date()))} &middot; ${r.bankLabel}</p>
    <div class="card">
      <h4>Coverage</h4>
      <div class="detail-row"><span class="dr-label">Connected account</span><span class="dr-value">${r.bankLabel}</span></div>
      <div class="detail-row"><span class="dr-label">History coverage</span><span class="dr-value">3 months</span></div>
    </div>
    <div class="card">
      <h4>Monthly spending</h4>
      <div class="detail-row"><span class="dr-label">Expected fixed monthly bills</span><span class="dr-value">$${fmt(r.monthlyFixedBills)}</span></div>
      <div class="detail-row"><span class="dr-label">Conservative monthly variable spending</span><span class="dr-value">$${fmt(r.monthlyVariable)}</span></div>
      <div class="detail-row"><span class="dr-label">Estimated monthly expenses</span><span class="dr-value gold">$${fmt(r.monthlyExpenses)}</span></div>
    </div>
    ${!isPrior ? `
    <div class="expandable" id="fixed-bills-exp">
      <div class="expandable-head" data-action="toggle-expand:fixed-bills-exp">Fixed bill breakdown<span class="exp-arrow">${SVG_ARROW}</span></div>
      <div class="expandable-body">${REPORT_CURRENT.fixedBreakdown.map(([label,amt])=>`<div class="breakdown-line"><span>${label}</span><b>$${fmt(amt)}</b></div>`).join('')}</div>
    </div>
    <div class="expandable" id="variable-exp">
      <div class="expandable-head" data-action="toggle-expand:variable-exp">Variable spending categories<span class="exp-arrow">${SVG_ARROW}</span></div>
      <div class="expandable-body">${REPORT_CURRENT.variableBreakdown.map(([label,amt])=>`<div class="breakdown-line"><span>${label}</span><b>$${fmt(amt)}</b></div>`).join('')}</div>
    </div>
    <div class="expandable" id="txn-exp">
      <div class="expandable-head" data-action="toggle-expand:txn-exp">A few recent transactions<span class="exp-arrow">${SVG_ARROW}</span></div>
      <div class="expandable-body">
        ${REPORT_CURRENT.transactions.map(([label,amt,method],i)=>`<div class="txn-row"><span class="txn-label">${label}<span class="txn-date">${fmtDate(addDays(new Date(),-(2+i*4)))} &middot; ${method}</span></span><span class="txn-amt">${amt<0?'-':''}$${fmt(Math.abs(amt))}</span></div>`).join('')}
        <p class="limitation-note" style="border-top:none;margin-top:8px;padding-top:0;">A few illustrative transactions &mdash; not your complete transaction history.</p>
      </div>
    </div>` : ''}
    <p class="limitation-note">Based on ${r.bankLabel}. Other accounts, cash expenses, and future unexpected bills may not be reflected here.</p>
    <div class="spacer"></div>
    <button class="btn-secondary" data-go="reports-landing">Back to my reports</button>
  `; },

  'financial-snapshot':(p)=>{
    const isPrior = p.set === 'prior';
    const r = isPrior ? REPORT_PRIOR : REPORT_CURRENT;
    return `
    <span class="prototype-tag">Prototype example</span>
    <h2 class="app-h1">Financial Snapshot</h2>
    <p class="app-sub">${isPrior ? 'Prior report set &middot; '+r.date : 'Report date &middot; '+(STATE.reportSetDate||fmtDate(new Date()))}</p>
    <div class="snapshot-equation">
      <div class="eq-part"><span class="eq-label">Take-home</span><span class="eq-val">$${fmt2(r.monthlyIncome)}</span></div>
      <span class="eq-op">&minus;</span>
      <div class="eq-part"><span class="eq-label">Expenses</span><span class="eq-val">$${fmt(r.monthlyExpenses)}</span></div>
      <span class="eq-op">=</span>
      <div class="eq-part"><span class="eq-label">What may be left</span><span class="eq-val gold">$${fmt2(r.cashRemaining)}</span></div>
    </div>
    <p class="app-sub">This is an estimate based on your Income and Expense Reports &mdash; it is <b>not</b> an approved borrowing limit, a repayment guarantee, or a recommendation to borrow any specific amount.</p>
    <div class="card">
      <h4>Source reports</h4>
      <div class="action-link-row" data-go="income-report" data-params='${JSON.stringify(isPrior?{set:'prior'}:{})}'>Income Report<span class="arrow">${SVG_ARROW}</span></div>
      <div class="action-link-row" data-go="expense-report" data-params='${JSON.stringify(isPrior?{set:'prior'}:{})}'>Expense Report<span class="arrow">${SVG_ARROW}</span></div>
    </div>
    <div class="spacer"></div>
    <button class="btn-secondary" data-go="reports-landing">Back to my reports</button>
  `; },

  'email-preview':(p)=> `
    <div class="email-mock">
      <div class="email-mock-topbar">Reviewer preview &middot; mock transactional email (never actually sent)</div>
      <div class="email-mock-body">
        <div class="email-mock-from">From: Sarf &lt;no-reply@sarf.com&gt;</div>
        <div class="email-mock-subject">Your Sarf financial reports are ready</div>
        <p class="email-mock-greeting">Hi ${demoFirstName()},<br><br>New financial reports are ready for you in your Sarf dashboard. Sign in any time to take a look.</p>
        <button class="email-mock-btn" data-action="email-cta" type="button">Go to my dashboard</button>
        <p class="email-mock-foot">This is an illustrative email preview for reviewers &mdash; no email is actually sent in this prototype, and no account figures are included in real Sarf emails.</p>
      </div>
    </div>
  `,
};

Object.assign(SCREENS, DASH_SCREENS);


const DASHBOARD_FAMILY = new Set(['dashboard','loan-detail','resolve','reconnect','account','sarf-score-detail','reports-landing','income-report','expense-report','financial-snapshot']);
['dashboard','loan-detail','resolve','reconnect','account','sarf-score-detail','reports-landing','income-report','expense-report','financial-snapshot','email-preview'].forEach(id=>NO_BAR.add(id));

const DASHBOARD_TITLES = {
  'loan-detail':'Loan detail', resolve:'Resolve payment issue', reconnect:'Reconnect your payroll',
  account:'Your account', 'sarf-score-detail':'About your Sarf Score', 'reports-landing':'Your financial reports',
  'income-report':'Income Report', 'expense-report':'Expense Report', 'financial-snapshot':'Financial Snapshot',
};

/* -------------------------------------------------------------------------
   CHROME SWAP (avatar/dropdown vs. app-flow back-btn/progress bar)
------------------------------------------------------------------------- */
function updateChrome(){
  const isDash = DASHBOARD_FAMILY.has(current);
  const headerRight = document.getElementById('header-right');
  const stepLabel = document.getElementById('step-label');
  const backBtn = document.getElementById('back-btn');
  if(headerRight) headerRight.style.display = (isDash && STATE.signedIn) ? 'flex' : 'none';
  if(headerRight){
    const av = document.getElementById('avatar-btn');
    if(av) av.textContent = initialsOf(STATE.fullName);
  }
  if(isDash){
    if(stepLabel) stepLabel.textContent = DASHBOARD_TITLES[current] || '';
    if(backBtn) backBtn.classList.toggle('hidden', current === 'dashboard' || STATE.history.length === 0);
  }
  const dd = document.getElementById('dropdown-sheet');
  if(dd && !STATE.dropdownOpen) dd.style.display = 'none';
}

/* -------------------------------------------------------------------------
   WRAPPED go() — side effects tied to specific transitions, then a
   sign-in guard for the whole dashboard family, then the real navigation.

   NOTE (9/26/26, per Jeff's follow-up): this used to also flip a
   showIncomeReadyBanner/showReportsReadyBanner flag here, which mountExtra()
   read to inject a non-blocking "your report is ready — go to your
   dashboard" banner on the Offer / Need-More-Than-You've-Earned / Borrowed
   Extra decline screens. That whole mid-application banner (and the
   injectBanner() helper that rendered it) has been removed — reports still
   go ready at the same points below (incomeReportReady / expenseReportReady
   / snapshotReportReady, used by the dashboard's own "reports ready" card),
   there's just no more in-application shortcut into the dashboard. The only
   way into the dashboard now is via Sign In (or completing the loan and
   landing on Congratulations).
------------------------------------------------------------------------- */
function go(id, params){
  params = params || {};

  if(id === 'processing'){
    STATE.signedIn = true; // an account already exists by this point (SMS-verified)
    STATE.incomeReportReady = true;
    STATE.reportSetDate = STATE.reportSetDate || fmtDate(new Date());
  }
  if(id === 'processing-update'){
    STATE.expenseReportReady = true; STATE.snapshotReportReady = true;
    STATE.reportSetDate = STATE.reportSetDate || fmtDate(new Date());
  }
  if(id === 'borrowed-extra-decline'){
    /* Interpretive decision (flagged in the delivered assumptions list): the
       existing approved bank-auth "Simulate: Borrowed Extra declined" branch
       short-circuits before processing-update, so it wouldn't otherwise mark
       reports ready. Sarf 03's acceptance criteria require the Expense
       Report + Snapshot to remain available after a Borrowed Extra decline,
       so this wrapper marks them ready here without altering the existing
       approved branch structure itself. */
    STATE.signedIn = true; // reaching bank-auth already implies SMS verification happened
    STATE.incomeReportReady = true; // and Pinwheel must have already succeeded to unlock Borrowed Extra at all
    STATE.expenseReportReady = true; STATE.snapshotReportReady = true;
    STATE.reportSetDate = STATE.reportSetDate || fmtDate(new Date());
    STATE.borrowedExtraDeclined = true;
  }
  if(id === 'congrats'){
    STATE.accountCreated = true;
    STATE.signedIn = true;
    if(STATE.loanRecord){ STATE.loanHistory = [STATE.loanRecord].concat(STATE.loanHistory||[]).slice(0,2); }
    STATE.loanRecord = buildLoanRecord({ status:'active', offsetDays:17 });
    STATE.loanStatus = 'active';
  }

  if(DASHBOARD_FAMILY.has(id) && !STATE.signedIn){
    goCore('signin', { forDashboard:true });
    return;
  }
  goCore(id, params);
}

function goBack(){ goBackCore(); }

function renderScreen(){
  renderScreenCore();
  updateChrome();
}

/* -------------------------------------------------------------------------
   WRAPPED mountExtra — runs the original app-flow wiring, then layers on
   banner injection and dashboard-family-specific wiring.
------------------------------------------------------------------------- */
function mountExtra(id){
  mountExtraCore(id);

  if(id === 'signin'){
    // core already wires email/password + invalid-credentials sim; nothing else needed
  }

  if(DASHBOARD_FAMILY.has(id)){
    if(id === 'dashboard'){
      const dc = document.getElementById('disconnect-payroll-btn');
    }
  }
}

/* -------------------------------------------------------------------------
   WRAPPED handleAction — new cases first, then falls through to the
   untouched core (employed-yes/no, verify, offer sliders, save-offer,
   signin-resume, info modals, etc.)
------------------------------------------------------------------------- */
function handleAction(action){
  if(action === 'signin-google' || action === 'signin-submit'){
    applyDemoIdentity();
    STATE.signedIn = true;
    go('dashboard', {replace:true});
    return;
  }
  if(action === 'congrats-to-dashboard'){ go('dashboard', {}); return; }
  if(action === 'email-cta'){ go('dashboard', {}); return; }

  if(action === 'dismiss-reports-card'){ STATE.reportsCardDismissed = true; renderScreen(); return; }
  if(action === 'toggle-payment-soon'){ STATE.showPaymentSoon = !STATE.showPaymentSoon; renderScreen(); return; }
  if(action === 'disconnect-payroll'){ STATE.payrollDisconnected = true; showToast('Payroll deduction disconnected.'); renderScreen(); return; }

  if(action === 'new-loan-active'){ showToast('You can apply for another loan after your current loan is paid off.'); return; }
  if(action === 'new-loan-paidoff'){
    if(STATE.loanRecord){ STATE.loanHistory = [STATE.loanRecord].concat(STATE.loanHistory||[]).slice(0,2); }
    STATE.loanRecord = null; STATE.loanStatus = 'none';
    STATE.isFirstLoan = false; STATE.requestedAmount = null; STATE.ewaOnly = false;
    STATE.scrolledToBottom = false; STATE.revealed = false; STATE.borrowedExtraDeclined = false; STATE.savedOffer = null;
    go('loan-amount', {});
    return;
  }

  if(action === 'dropdown-toggle'){
    STATE.dropdownOpen = !STATE.dropdownOpen;
    const dd = document.getElementById('dropdown-sheet');
    if(dd) dd.style.display = STATE.dropdownOpen ? 'block' : 'none';
    return;
  }
  if(action === 'dropdown-home'){ STATE.dropdownOpen=false; go('dashboard', {}); return; }
  if(action === 'dropdown-reports'){ STATE.dropdownOpen=false; go('reports-landing', {}); return; }
  if(action === 'dropdown-account'){ STATE.dropdownOpen=false; go('account', {}); return; }
  if(action === 'dropdown-comms'){ STATE.dropdownOpen=false; showToast(OOS_MESSAGES['oos-comms']); return; }
  if(action === 'dropdown-signout'){
    STATE.dropdownOpen=false; STATE.signedIn=false;
    go('welcome', {replace:true});
    return;
  }

  if(action.indexOf('select-provider:') === 0){
    const name = action.slice('select-provider:'.length);
    currentParams = Object.assign({}, currentParams, { selectedProvider:name });
    renderScreen();
    return;
  }
  if(action === 'confirm-reconnect'){
    showToast('Payroll reconnected.');
    if(STATE.loanStatus === 'delinquent'){
      STATE.loanStatus = 'active';
      if(STATE.loanRecord) STATE.loanRecord.status = 'active';
    }
    const returnTo = currentParams.returnTo || 'dashboard';
    go(returnTo, {replace:true});
    return;
  }

  if(action.indexOf('toggle-expand:') === 0){
    const elId = action.slice('toggle-expand:'.length);
    const el = document.getElementById(elId);
    if(el) el.classList.toggle('open');
    return;
  }

  if(action.indexOf('edit-field-') === 0){ return; } // handled by the dedicated listener below

  if(Object.prototype.hasOwnProperty.call(OOS_MESSAGES, action)){ showToast(OOS_MESSAGES[action]); return; }

  handleActionCore(action);
}

/* Dedicated inline-edit wiring for Your Account's profile fields — needs the
   clicked element itself, not just the action string, so it's a small
   separate listener rather than a handleAction() case. */
document.getElementById('screen-body').addEventListener('click', function(e){
  const editBtn = e.target.closest('[data-action^="edit-field-"]');
  if(!editBtn) return;
  const field = editBtn.dataset.action.replace('edit-field-','');
  const row = editBtn.closest('.profile-field');
  if(!row) return;
  const valEl = row.querySelector('[data-value]');
  if(!valEl || row.querySelector('.pf-input')) return;
  const currentVal = valEl.textContent;
  const input = document.createElement('input');
  input.className = 'pf-input'; input.value = currentVal;
  valEl.replaceWith(input);
  input.focus();
  function commit(){
    const newVal = input.value.trim() || currentVal;
    if(field === 'first') STATE.fullName = newVal + ' ' + demoLastName();
    else if(field === 'last') STATE.fullName = demoFirstName() + ' ' + newVal;
    else if(field === 'email') STATE.email = newVal;
    else if(field === 'phone') STATE.phone = newVal;
    const span = document.createElement('span');
    span.className = 'pf-value'; span.setAttribute('data-value','');
    span.textContent = newVal;
    input.replaceWith(span);
    showToast('Profile updated.');
  }
  input.addEventListener('blur', commit);
  input.addEventListener('keydown', (ev)=>{ if(ev.key === 'Enter') input.blur(); });
});

/* -------------------------------------------------------------------------
   HEADER-RIGHT WIRING (avatar / dropdown) — elements exist in the shell
   HTML from page load, so this wiring runs once here at script-init time.
------------------------------------------------------------------------- */
(function wireHeaderChrome(){
  const avatarBtn = document.getElementById('avatar-btn');
  const dropdown = document.getElementById('dropdown-sheet');
  if(avatarBtn){
    avatarBtn.addEventListener('click', function(e){
      e.stopPropagation();
      handleAction('dropdown-toggle');
    });
  }
  /* The dropdown lives in the header (a sibling of #screen-body, inside
     .brand-row), so it's outside the delegated data-go/data-action click
     handler that only listens on #screen-body — it needs its own listener. */
  if(dropdown){
    dropdown.addEventListener('click', function(e){
      e.stopPropagation();
      const item = e.target.closest('.dropdown-item');
      if(!item) return;
      handleAction(item.dataset.action);
    });
  }
  document.addEventListener('click', function(){
    if(STATE.dropdownOpen){ STATE.dropdownOpen = false; if(dropdown) dropdown.style.display = 'none'; }
  });
})();

/* =========================================================================
   REVIEWER-ONLY SCENARIO SELECTOR
   Outside the consumer phone UI entirely (lives in the right-hand reviewer
   panel). Each scenario fully re-derives STATE from resetAllState() before
   setting its own fixture, so scenarios never mix or leak into each other.
========================================================================= */
function markAllReportsReady(){
  STATE.incomeReportReady = true; STATE.expenseReportReady = true; STATE.snapshotReportReady = true;
  STATE.reportSetDate = STATE.reportSetDate || fmtDate(new Date());
}
function markIncomeReportReady(){
  STATE.incomeReportReady = true;
  STATE.reportSetDate = STATE.reportSetDate || fmtDate(new Date());
}

const SCENARIOS = [
  { id:'new-customer', label:'New customer application', note:'Starts a brand-new application from Welcome.', run(){
      resetAllState();
      go('welcome', {replace:true});
  }},
  { id:'returning-signin', label:'Returning customer sign-in', note:'A verified customer with no active loan, landing on the shared sign-in screen.', run(){
      resetAllState(); applyDemoIdentity();
      STATE.signedIn = false;
      go('signin', {replace:true});
  }},
  { id:'active-loan', label:'Active loan', note:'Already Earned-only loan, on schedule, with loan history and all reports ready.', run(){
      resetAllState(); applyDemoIdentity();
      STATE.requestedAmount = 500; STATE.earnedSoFar = 1000; STATE.isFirstLoan = true; STATE.ewaOnly = true;
      STATE.signedIn = true; STATE.accountCreated = true;
      STATE.loanRecord = buildLoanRecord({ status:'active', offsetDays:9, id:'SF-30001' });
      STATE.loanStatus = 'active';
      STATE.loanHistory = [PRIOR_LOAN];
      markAllReportsReady();
      go('dashboard', {replace:true});
  }},
  { id:'payment-attention', label:'Payment needs attention', note:'A combo loan whose Already Earned deduction was missed 3 days ago.', run(){
      resetAllState(); applyDemoIdentity();
      STATE.requestedAmount = 1250; STATE.earnedSoFar = 1000; STATE.isFirstLoan = true; STATE.ewaOnly = false;
      STATE.signedIn = true; STATE.accountCreated = true;
      STATE.loanRecord = buildLoanRecord({ status:'delinquent', offsetDays:-3, overdueDays:3, id:'SF-30002' });
      STATE.loanStatus = 'delinquent';
      markAllReportsReady();
      go('dashboard', {replace:true});
  }},
  { id:'paid-off', label:'Paid-off loan', note:'No active loan; "Get another loan" launches the returning-customer application journey.', run(){
      resetAllState(); applyDemoIdentity();
      STATE.requestedAmount = 750; STATE.earnedSoFar = 1000; STATE.isFirstLoan = true; STATE.ewaOnly = true;
      STATE.signedIn = true; STATE.accountCreated = true;
      STATE.loanRecord = buildLoanRecord({ status:'paidoff', offsetDays:-35, id:'SF-30003' });
      STATE.loanStatus = 'paidoff';
      STATE.loanHistory = [PRIOR_LOAN];
      markAllReportsReady();
      go('dashboard', {replace:true});
  }},
  { id:'income-only', label:'Income Report only', note:'Pinwheel succeeded; no Plaid, no loan taken — reports still fully reachable.', run(){
      resetAllState(); applyDemoIdentity();
      STATE.signedIn = true; STATE.accountCreated = true;
      STATE.loanStatus = 'none'; STATE.loanRecord = null;
      markIncomeReportReady();
      go('dashboard', {replace:true});
  }},
  { id:'all-reports', label:'All financial reports ready', note:'Combo loan, active, with Income + Expense + Snapshot all ready.', run(){
      resetAllState(); applyDemoIdentity();
      STATE.requestedAmount = 1250; STATE.earnedSoFar = 1000; STATE.isFirstLoan = true; STATE.ewaOnly = false;
      STATE.signedIn = true; STATE.accountCreated = true;
      STATE.loanRecord = buildLoanRecord({ status:'active', offsetDays:12, id:'SF-30004' });
      STATE.loanStatus = 'active';
      markAllReportsReady();
      go('dashboard', {replace:true});
  }},
  { id:'extra-declined', label:'Borrowed Extra declined, reports retained', note:'Bank review didn’t qualify for the extra amount; Expense Report + Snapshot remain available.', run(){
      resetAllState(); applyDemoIdentity();
      STATE.requestedAmount = 1250; STATE.earnedSoFar = 1000; STATE.isFirstLoan = true;
      STATE.signedIn = true; STATE.accountCreated = true; STATE.borrowedExtraDeclined = true;
      STATE.loanStatus = 'none'; STATE.loanRecord = null;
      markAllReportsReady();
      go('dashboard', {replace:true});
  }},
];

function runScenario(id){
  const s = SCENARIOS.find(x=>x.id===id);
  if(!s) return;
  STATE.scenario = id;
  s.run();
}


/* -------------------------------------------------------------------------
   Fill REPORT_CURRENT.paychecks relative to "today" now that addDays/fmtDate
   are in scope (they're declared earlier in the ported app-flow script).
------------------------------------------------------------------------- */
REPORT_CURRENT.paychecks = [
  [fmtDate(addDays(new Date(), -2)), REPORT_CURRENT.typicalPaycheck],
  [fmtDate(addDays(new Date(), -16)), REPORT_CURRENT.conservativePaycheck],
  [fmtDate(addDays(new Date(), -30)), REPORT_CURRENT.typicalPaycheck],
  [fmtDate(addDays(new Date(), -44)), REPORT_CURRENT.typicalPaycheck],
];

initCore();

})();
