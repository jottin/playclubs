/*
 * CLUBS - UI layer: rendering, animations, dialogs, tooltips.
 * No game rules in here. game.js tells it what to show.
 */
(function (root) {
  'use strict';
  const R = root.ClubsRules;

  const $ = (sel, parent) => (parent || document).querySelector(sel);
  const $$ = (sel, parent) => Array.from((parent || document).querySelectorAll(sel));
  const SUIT_ORDER = R.SUITS; // clubs, diamonds, spades, hearts: black/red alternate after the clubs
  const BASE = 'translate(-50%, -50%)';
  // The cards are centred with translate(-50%, -50%). Some WebKit builds (Chrome on iPad) resolve that percentage wrongly on the first
  // animation frame, so animated transforms use the same offset in pixels instead.
  const pxBase = (el) => 'translate(' + -el.offsetWidth / 2 + 'px,' + -el.offsetHeight / 2 + 'px)';
  const ORDINAL = ['', '1st', '2nd', '3rd', '4th'];

  const els = {};
  let handCards = new Map(); // card id -> card
  let onHandClick = function () {};
  let zCounter = 1;
  let tipTimer = null;

  const UI = { timeScale: 1 };

  /* ---------- timing helpers ---------- */

  function motionScale() {
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return UI.timeScale * (reduce ? 0.3 : 1);
  }
  const SLIDE = 0.8; // card slide animations take this fraction of their original time (smaller = faster)
  const dur = (ms) => Math.max(1, ms * SLIDE * motionScale());
  // The game's waits stop while the Settings dialog is open (UI.sleep resolves only once it closes).
  let pauseGate = null;
  UI.sleep = (ms) =>
    new Promise((resolve) => setTimeout(resolve, Math.max(0, ms * UI.timeScale))).then(() => pauseGate);

  /* ---------- setup ---------- */

  UI.init = function (handlers) {
    onHandClick = handlers.onHandClick;
    els.board = $('#board');
    els.table = $('#table');
    els.boardCards = $('#board-cards');
    els.hand = $('#hand');
    els.status = $('#status');
    els.statusItems = {};
    ['round', 'book', 'lead', 'zone'].forEach((key) => (els.statusItems[key] = $('#status-' + key)));
    els.deal = $('#deal-btn');
    els.tooltip = $('#tooltip');
    els.bookLayer = $('#book-layer');
    els.bookTitle = $('#book-title');
    els.bookText = $('#book-text');
    els.bookBtn = $('#book-continue');
    els.modalLayer = $('#modal-layer');
    els.modal = $('#modal');
    els.cards = {};
    R.SEATS.forEach((seat) => (els.cards[seat] = $('.scorecard[data-seat="' + seat + '"]')));
    initSettings();
  };

  /* ---------- Settings and Rules dialogs ---------- */

  // Opens from a button; the game pauses (UI.sleep waits) while it is open. Returns { open, close }.
  function wireDialog(layerSel, openSel, closeSel, onOpen, onClose) {
    const layer = $(layerSel);
    const btn = $(openSel);
    const closeBtn = $(closeSel);
    let release = null;
    function open() {
      if (pauseGate) return; // one dialog at a time
      pauseGate = new Promise((resolve) => (release = resolve));
      if (onOpen) onOpen();
      showLayer(layer, true);
      closeBtn.focus({ preventScroll: true });
    }
    function close() {
      if (!layer.classList.contains('show')) return;
      showLayer(layer, false);
      if (release) release();
      release = null;
      pauseGate = null;
      btn.focus({ preventScroll: true });
      if (onClose) onClose();
    }
    btn.addEventListener('click', open);
    closeBtn.addEventListener('click', close);
    layer.addEventListener('click', (e) => { if (e.target === layer) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    return { open: open, close: close };
  }

  function initSettings() {
    const S = window.ClubsSettings;
    const confirmSw = $('#set-confirm');
    const soundSw = $('#set-sound');
    const expertSw = $('#set-expert');
    const note = $('#set-note');
    let expertAtOpen = false; // Expert Mode as it was when the dialog opened

    function renderSwitch(sw, on) {
      sw.setAttribute('aria-checked', String(on));
      $('.switch-state', sw).textContent = on ? 'On' : 'Off';
    }
    function render() {
      const v = S.get();
      renderSwitch(confirmSw, v.confirmBooks);
      renderSwitch(soundSw, v.sound);
      renderSwitch(expertSw, v.expertMode);
      // Changing the mode restarts the game when the dialog closes (below), so say so, in bold. Switching it and back again does nothing.
      const restart = v.expertMode !== expertAtOpen;
      note.classList.toggle('is-strong', restart);
      note.textContent = !restart
        ? ''
        : v.expertMode
          ? 'Enabling Expert Mode will reset the game to ' + R.levelFor(true).games + ' playable games. Press the close button to continue.'
          : 'Disabling Expert Mode will reset the game to ' + R.levelFor(false).games + ' playable game. Press the close button to continue.';
    }
    const dlg = wireDialog('#settings-layer', '#settings-btn', '#settings-close', () => {
      expertAtOpen = S.get().expertMode;
      render();
    }, () => {
      // Closed with the mode changed (either way): start over as a fresh game in the new mode. The setting is already saved, so a
      // reload is the cleanest restart (it drops every timer and animation of the game in progress and lands on the Deal button).
      if (S.get().expertMode !== expertAtOpen) {
        // Drop any #section from the address first, or the reload would scroll back down to it (nav.js honours the hash on load).
        try { window.history.replaceState(null, '', window.location.pathname + window.location.search); } catch (e) { /* ignore */ }
        window.location.reload();
      }
    });
    UI.openSettings = dlg.open;
    UI.closeSettings = dlg.close;

    confirmSw.addEventListener('click', () => S.set({ confirmBooks: !S.get().confirmBooks }));
    soundSw.addEventListener('click', () => {
      S.set({ sound: !S.get().sound });
      if (S.get().sound && window.ClubsSound) window.ClubsSound.play('phip'); // a sample click when turned on
    });
    expertSw.addEventListener('click', () => S.set({ expertMode: !S.get().expertMode }));
    S.onChange(render);

    // The About, Rules, FAQs, Support and Privacy sections live below the game (see nav.js). The "Enjoying the game?" dialog
    // uses this to jump to one of them, either a section ("leave-tip") or an element inside one ("faq-contact").
    UI.openHelpAt = function (section, anchorId) {
      if (window.ClubsNav) window.ClubsNav.go(anchorId || section);
    };
  }

  // The Deal button at the start of every game. Resolves when it is tapped (the tap also unlocks browser audio).
  UI.waitForDeal = function () {
    return new Promise((resolve) => {
      els.deal.hidden = false;
      const done = () => {
        els.deal.removeEventListener('click', done);
        els.deal.hidden = true;
        resolve();
      };
      els.deal.addEventListener('click', done);
    });
  };

  // Fill the status elements (each is its own div in index.html): { round, book, lead, zone }.
  // A field you leave out is blanked, and a blank element takes no space. A plain string goes in "lead".
  UI.setStatus = function (fields) {
    const f = typeof fields === 'string' ? { lead: fields } : fields || {};
    Object.keys(els.statusItems).forEach((key) => {
      els.statusItems[key].textContent = f[key] || '';
    });
  };

  /* ---------- scorecards ---------- */

  UI.setActive = function (seat) {
    R.SEATS.forEach((s) => els.cards[s].classList.toggle('active', s === seat));
  };

  // Write each seat's current display name (R.SEAT_NAME) onto its scorecard.
  UI.setNames = function () {
    R.SEATS.forEach((seat) => {
      $('.name', els.cards[seat]).textContent = R.SEAT_SHORT[seat];
    });
    // The human player has no name: the south scorecard reads "You" and the hand label "Your Hand".
    const handTitle = $('.hand-title');
    if (handTitle) handTitle.textContent = 'Your Hand';
  };

  // `before` (optional, Expert Mode's second game): game 1's final score, shown first in a <span> ahead of "+value".
  UI.setScore = function (seat, field, value, animate, before) {
    const b = $('[data-field="' + field + '"]', els.cards[seat]);
    const split = before !== null && before !== undefined;
    if (field === 'game') els.cards[seat].dataset.score = String(value); // this game's score: used to see whether an Over penalty would bounce
    if (b.textContent === (split ? before + '|' : '') + value && b.querySelectorAll('span').length === (split ? 2 : 0)) return; // already showing this
    if (!split) b.textContent = value;
    else b.innerHTML = '<span>' + before + '</span><span>|</span>' + value;
    if (animate) {
      b.classList.remove('bump');
      void b.offsetWidth;
      b.classList.add('bump');
    }
  };
  // Colour of an Over count (the clubs that count toward the 6-club penalty), only ever for points that are gained or lost:
  //   ''       0, 1 or 2: nothing is at risk (default white)
  //   'warn'   3, 4 or 5: orange, one step from a penalty
  //   'bad'    6 or more: the penalty is coming (red)
  //   'bounce' 6 or more AND the -30 takes the player's game score to 50 or below, so a +100 bounce follows (blue)
  function overLevel(count, score) {
    if (count < R.TALLY_LIMIT) return count >= 3 ? 'warn' : '';
    const after = score - R.TALLY_PENALTY * Math.floor(count / R.TALLY_LIMIT);
    return after <= R.CAP_LOW ? 'bounce' : 'bad';
  }
  // data-lvl colours the zone number and the arrow, data-over-lvl the Over number (see styles.css).
  function refreshZoneState(seat) {
    const card = els.cards[seat];
    const zone = card.dataset.zone;
    if (zone === undefined) {
      delete card.dataset.bidState;
      delete card.dataset.lvl;
      delete card.dataset.overLvl;
      return;
    }
    const won = Number(card.dataset.won || 0);
    const tally = Number(card.dataset.tally || 0);
    const score = Number(card.dataset.score === undefined ? R.START_POINTS : card.dataset.score);
    if (zone === 'none') {
      // no zone: every club joins the Over count (no arrow, the zone is left alone). The No-Zone number only takes a colour once a club is won.
      const lvl = overLevel(tally + won, score);
      if (won > 0) card.dataset.bidState = 'deficit';
      else delete card.dataset.bidState;
      card.dataset.lvl = won > 0 ? lvl : '';
      card.dataset.overLvl = lvl;
      return;
    }
    const z = R.zoneOf(Number(zone));
    // over the zone: an arrow (every club joins the Over count). In the zone: green \u2713. No clubs yet: neutral.
    // A zone that allows 0 clubs (0-2) is not green until a club has actually been played into a book this round
    // (or the round is over), so it does not light up for nothing. Winning clubs inside the zone is green as always.
    const inZone = won >= z.min && won <= z.max;
    const live = won > 0 || clubsPlayed > 0 || booksDone >= R.BOOKS_PER_ROUND;
    card.dataset.bidState = won > z.max ? 'over' : inZone && live ? 'exact' : won > 0 && !inZone ? 'under' : 'waiting';
    if (won > z.max) {
      const lvl = overLevel(tally + won, score);
      card.dataset.lvl = lvl;
      card.dataset.overLvl = lvl;
    } else {
      card.dataset.lvl = '';
      card.dataset.overLvl = overLevel(tally, score); // a carried count of 3, 4 or 5 is orange from the start of the round
    }
  }
  let booksDone = 0; // books finished so far this round
  let clubsPlayed = 0; // clubs that have been played into a finished book this round
  UI.setRoundProgress = function (books, clubs) {
    booksDone = books;
    clubsPlayed = clubs;
    R.SEATS.forEach(refreshZoneState);
  };

  // Sets a scorecard value's HTML and gives it the little "bump" when it changed.
  function setField(seat, field, html, animate) {
    const b = $('[data-field="' + field + '"]', els.cards[seat]);
    if (b.innerHTML === html) return;
    b.innerHTML = html;
    if (animate) {
      b.classList.remove('bump');
      void b.offsetWidth;
      b.classList.add('bump');
    }
  }
  // The label in front of a value ("In-Zone:", "No-Zone:", "Over:") is the text just before the <b>.
  function setLabel(seat, field, text) {
    const span = $('[data-field="' + field + '"]', els.cards[seat]).parentNode;
    if (span.firstChild && span.firstChild.nodeType === 3) span.firstChild.nodeValue = text + '\u00a0';
  }

  // Each scorecard has two lines of numbers:
  //   zone holder:  "In-Zone: n" = clubs won this round while still inside the zone (0, 1 or 2; back to 0 with an arrow once a
  //                 third club takes the player out of the zone), and "Over: n" = the clubs counted toward the penalty (carries from round to round)
  //   no zone:      "No-Zone: n" = clubs won this round, and "Over: n" = the Over count including every club won this round (no points are earned)
  // zone: 0 or null (no zone this round). tally: the Over count carried into this round.
  UI.setZone = function (seat, zone, animate, tally) {
    if (animate && window.ClubsSound) window.ClubsSound.play('phip'); // a zone is issued ("no zone" gets the same tick)
    const card = els.cards[seat];
    card.dataset.zone = zone === null ? 'none' : String(zone);
    card.dataset.won = '0';
    card.dataset.tally = String(tally || 0);
    setLabel(seat, 'zone', zone === null ? 'No-Zone:' : 'In-Zone:');
    setLabel(seat, 'won', 'Over:');
    setField(seat, 'zone', '0', animate);
    setField(seat, 'won', String(tally || 0), animate);
    refreshZoneState(seat);
  };

  // won: clubs this player has won so far THIS round.
  UI.setWon = function (seat, won, animate) {
    const card = els.cards[seat];
    card.dataset.won = String(won);
    const zone = card.dataset.zone === 'none' || card.dataset.zone === undefined ? null : Number(card.dataset.zone);
    if (zone === null) {
      setField(seat, 'zone', String(won), animate); // No-Zone: the round's clubs, and every one of them joins the Over count
      setField(seat, 'won', String(Number(card.dataset.tally || 0) + won), animate);
    } else {
      const out = won > R.zoneOf(zone).max; // a third club: every club joins the Over count and In-Zone goes back to 0
      setField(seat, 'zone', out ? '0' : String(won), animate);
      setField(seat, 'won', String(Number(card.dataset.tally || 0) + (out ? won : 0)), animate);
    }
    refreshZoneState(seat);
  };

  // The round is over: Over shows the count that carries into the next round.
  UI.setTally = function (seat, tally, animate) {
    els.cards[seat].dataset.tally = String(tally);
    els.cards[seat].dataset.overLvl = tally >= 3 ? 'warn' : ''; // the carried count (3, 4 or 5 is orange); the zone number and arrow keep the round's colour
    setField(seat, 'won', String(tally), animate);
  };

  UI.resetTallies = function () {
    R.SEATS.forEach((seat) => { delete els.cards[seat].dataset.tally; });
  };

  UI.clearZones = function () {
    R.SEATS.forEach((seat) => {
      const card = els.cards[seat];
      delete card.dataset.zone;
      delete card.dataset.bidState;
      delete card.dataset.lvl;
      if (Number(card.dataset.tally || 0) >= 3) card.dataset.overLvl = 'warn'; // a carried count of 3, 4 or 5 stays orange
      else delete card.dataset.overLvl;
      card.dataset.won = '0';
      booksDone = 0;
      clubsPlayed = 0;
      setLabel(seat, 'zone', 'Zone:');
      setLabel(seat, 'won', 'Over:');
      $('[data-field="zone"]', card).innerHTML = '&ndash;';
      $('[data-field="won"]', card).textContent = card.dataset.tally || '0';
    });
  };

  function seatRect(seat) {
    return els.cards[seat].getBoundingClientRect();
  }

  /* ---------- cards ---------- */

  function cardEl(card, tag) {
    const el = document.createElement(tag || 'div');
    const red = card.suit === 'hearts' || card.suit === 'diamonds';
    el.className = 'card' + (red ? ' red' : '');
    el.dataset.id = card.id;
    el.setAttribute('aria-label', card.label + ' of ' + card.suit);
    el.innerHTML =
      '<span class="val">' + card.label + '</span>' +
      '<span class="val val-b" aria-hidden="true">' + card.label + '</span>' + // second index, bottom-left, so an overlapped card still shows its value
      '<svg class="suit" aria-hidden="true"><use href="#s-' + card.suit + '"/></svg>';
    return el;
  }

  function sortHand(cards) {
    return cards.slice().sort((a, b) => SUIT_ORDER.indexOf(a.suit) - SUIT_ORDER.indexOf(b.suit) || a.rank - b.rank);
  }

  UI.renderHand = function (cards) {
    els.hand.innerHTML = '';
    handCards = new Map();
    els.hand.style.setProperty('--n', Math.max(cards.length, 1));
    sortHand(cards).forEach((card) => {
      const el = cardEl(card, 'button');
      el.type = 'button';
      el.classList.add('hand-card', 'dim');
      el.setAttribute('aria-disabled', 'true');
      el.addEventListener('click', () => onHandClick(card, el));
      els.hand.appendChild(el);
      handCards.set(card.id, card);
    });
  };

  // legalIds: Set of playable card ids, or null when it is not the dealer's turn.
  UI.markHand = function (legalIds) {
    els.hand.querySelectorAll('.hand-card').forEach((el) => {
      const ok = !!legalIds && legalIds.has(el.dataset.id);
      el.classList.toggle('playable', ok);
      el.classList.toggle('dim', !ok);
      el.setAttribute('aria-disabled', ok ? 'false' : 'true');
    });
  };

  UI.handCardRect = function (id) {
    const el = els.hand.querySelector('[data-id="' + id + '"]');
    return el ? el.getBoundingClientRect() : null;
  };

  UI.removeHandCard = function (id) {
    const el = els.hand.querySelector('[data-id="' + id + '"]');
    if (el) el.remove();
    handCards.delete(id);
    els.hand.style.setProperty('--n', Math.max(handCards.size, 1));
  };

  /* ---------- board animations ---------- */

  // Ease a card from its origin (the dealer's hand card, or the AI's scorecard) to its slot.
  UI.placeCard = function (seat, card, fromRect) {
    const el = cardEl(card);
    el.classList.add('board-card');
    el.dataset.seat = seat;
    el.style.zIndex = String(++zCounter);
    els.boardCards.appendChild(el);

    if (window.ClubsSound) window.ClubsSound.play('slide'); // card slides onto the felt
    const to = el.getBoundingClientRect();
    const from = fromRect || seatRect(seat);
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const scale = fromRect ? fromRect.width / to.width : 0.7;

    const pb = pxBase(el);
    const startTransform = pb + ' translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')';
    const startOpacity = fromRect ? 1 : 0.15;
    // Paint the starting frame right away. Some browsers start an animation a frame late and would flash the card at its final slot first.
    el.style.transform = startTransform;
    el.style.opacity = String(startOpacity);

    const anim = el.animate(
      [
        { transform: startTransform, opacity: startOpacity },
        { transform: pb + ' translate(0px,0px) scale(1)', opacity: 1 },
      ],
      { duration: dur(480), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'both' }
    );
    // Tidy up whether the animation finished or was cancelled (the browser can cancel animations while the app is in the background).
    const settle = () => {
      el.style.removeProperty('transform'); // back to the stylesheet position, which is identical to the last frame
      el.style.removeProperty('opacity');
      try {
        anim.cancel();
      } catch (e) {}
    };
    return anim.finished.then(settle, settle);
  };

  // The first club of a book has been played: a club icon pulses out from the middle of that player's scorecard, then fades
  // away (see .club-pulse in the stylesheet). game.js calls this once per book, for the first club only.
  // The icon lives in the board layer, not inside the scorecard, so its blend mode also works against the felt around the card.
  UI.clubAlert = function (seat) {
    const card = els.cards[seat];
    const layer = document.getElementById('board-inner');
    if (!card || !layer) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const NS = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(NS, 'svg');
    icon.setAttribute('class', 'club-pulse');
    icon.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(NS, 'use');
    use.setAttribute('href', '#s-clubs');
    icon.appendChild(use);
    const r = card.getBoundingClientRect();
    const b = layer.getBoundingClientRect();
    icon.style.left = r.left - b.left + r.width / 2 + 'px'; // centred on the scorecard
    icon.style.top = r.top - b.top + r.height / 2 + 'px';
    const remove = () => icon.remove();
    icon.addEventListener('animationend', remove);
    setTimeout(remove, 1500); // in case the browser never finishes the animation (for example, in a background tab)
    layer.appendChild(icon);
  };

  // Mark the card that won the book with .is-winner so the stylesheet can highlight it. It stays until the pile gathers.
  UI.markWinner = function (cardId) {
    const el = els.boardCards.querySelector('[data-id="' + cardId + '"]');
    if (el) el.classList.add('is-winner');
  };

  // Gather the four cards into a loose, slightly offset pile, then slide the pile into the winner's scorecard.
  UI.collectBook = async function (winnerSeat) {
    const cards = Array.from(els.boardCards.children);
    if (!cards.length) return;
    cards.forEach((el) => el.classList.remove('is-winner')); // the highlight ends as the cards start to pile up
    const t = els.table.getBoundingClientRect();
    const cx = t.left + t.width / 2;
    const cy = t.top + t.height / 2;
    const jitter = [[-7, -5, -6], [6, -3, 4], [-4, 6, -2], [5, 5, 7]]; // x, y, rotation of each card in the pile

    const rects = cards.map((el) => el.getBoundingClientRect());
    const pile = rects.map((r, i) => {
      const j = jitter[i % jitter.length];
      return { x: cx - (r.left + r.width / 2) + j[0], y: cy - (r.top + r.height / 2) + j[1], rot: j[2] };
    });
    // The seat tilt comes from the CSS `rotate` property. WebKit can mishandle that property next to an animated transform, so for the
    // animation it is turned off and applied as the first function of the transform, which gives exactly the same result.
    const tilt = new Map(cards.map((el) => [el, parseFloat(getComputedStyle(el).rotate) || 0]));
    const tr = (el, x, y, rot, scale) => 'rotate(' + tilt.get(el) + 'deg) ' + pxBase(el) + ' translate(' + x + 'px,' + y + 'px) rotate(' + rot + 'deg) scale(' + (scale || 1) + ')';

    // One animation per card (stack, then slide to the scorecard), so there is no hand-off between two animations.
    const target = seatRect(winnerSeat);
    const d1 = dur(380), d2 = dur(480);
    const split = d1 / (d1 + d2);
    if (window.ClubsSound) setTimeout(() => window.ClubsSound.play('shhhuuu'), d1);
    await Promise.all(
      cards.map((el, i) => {
        const r = rects[i];
        const tx = target.left + target.width / 2 - (r.left + r.width / 2);
        const ty = target.top + target.height / 2 - (r.top + r.height / 2);
        el.style.rotate = 'none';
        el.style.transform = tr(el, 0, 0, 0); // the first frame, painted at once even if the animation starts a frame late
        return el.animate(
          [
            { transform: tr(el, 0, 0, 0), opacity: 1, offset: 0, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' }, // same function list as the later frames, so browsers interpolate each function instead of whole matrices
            { transform: tr(el, pile[i].x, pile[i].y, pile[i].rot), opacity: 1, offset: split, easing: 'cubic-bezier(0.5, 0, 0.75, 0.4)' },
            { opacity: 1, offset: split + (1 - split) * 0.7 },
            { transform: tr(el, tx, ty, pile[i].rot, 0.4), opacity: 0, offset: 1 },
          ],
          { duration: d1 + d2, fill: 'both' }
        ).finished.catch(() => {});
      })
    );

    els.boardCards.innerHTML = '';
    const card = els.cards[winnerSeat];
    card.classList.remove('receive');
    void card.offsetWidth;
    card.classList.add('receive');
  };

  // Face-down hand of a computer player, drawn behind its scorecard. n = cards left (0 empties it).
  UI.setOppHand = function (seat, n) {
    const box = document.querySelector('.opp-hand[data-seat="' + seat + '"]');
    if (!box) return;
    box.style.setProperty('--n', Math.max(n, 1));
    while (box.children.length > n) box.lastChild.remove();
    while (box.children.length < n) {
      const c = document.createElement('div');
      c.className = 'card-back';
      c.style.setProperty('--i', box.children.length);
      box.appendChild(c);
    }
  };

  // Deal animation: every card of all four hands shows up one by one, the four hands at the same time (the i-th
  // card of each hand together). The whole deal takes about DEAL_MS at an even pace (no easing), with a shuffle sound
  // of the same length. Returns a promise that resolves once the last card is down.
  const DEAL_MS = 500;
  const DEAL_POP_MS = 100;
  const DEAL_DELAY_MS = 300; // a short wait after the Deal button is pressed, before the first card shows
  UI.animateDeal = function () {
    const hands = [els.hand].concat([].slice.call(document.querySelectorAll('.opp-hand')));
    const lists = hands.map((h) => [].slice.call(h.children));
    const n = Math.max.apply(null, lists.map((l) => l.length).concat([1]));
    const total = Math.max(1, DEAL_MS * motionScale());
    const pop = Math.max(1, DEAL_POP_MS * motionScale());
    const wait = DEAL_DELAY_MS * motionScale();
    const lastStart = Math.max(0, total - pop);
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !Element.prototype.animate) return Promise.resolve();
    if (window.ClubsSound) setTimeout(() => window.ClubsSound.play('shuffle'), wait);
    const anims = [];
    lists.forEach((list) => {
      list.forEach((el, i) => {
        el.style.opacity = '0';
        const x = n > 1 ? i / (n - 1) : 0;
        const delay = lastStart * x; // an even gap between cards
        const a = el.animate(
          [
            { opacity: 0, translate: '0 -18px', scale: '0.82' },
            { opacity: 1, translate: '0 0', scale: '1' },
          ],
          { duration: pop, delay: wait + delay, easing: 'linear', fill: 'backwards' }
        );
        a.onfinish = () => { el.style.opacity = ''; };
        a.oncancel = a.onfinish;
        anims.push(a.finished.catch(() => {}));
      });
    });
    return Promise.all(anims);
  };

  UI.clearBoard = function () {
    els.boardCards.innerHTML = '';
    zCounter = 1;
  };

  /* ---------- tooltip ---------- */

  UI.tooltip = function (text, anchor) {
    const tip = els.tooltip;
    tip.textContent = text;
    tip.classList.add('show');
    const r = anchor.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const cx = r.left + r.width / 2;
    const left = Math.min(Math.max(cx - w / 2, 8), window.innerWidth - w - 8);
    tip.style.left = left + 'px';
    tip.style.top = Math.max(8, r.top - h - 12) + 'px';
    tip.style.setProperty('--arrow-x', cx - left + 'px');
    clearTimeout(tipTimer);
    tipTimer = setTimeout(() => tip.classList.remove('show'), 3000); // always 3 seconds, then vanish
  };

  /* ---------- dialogs ---------- */

  function showLayer(layer, on) {
    layer.classList.toggle('show', on);
    layer.setAttribute('aria-hidden', on ? 'false' : 'true');
  }

  // Book confirmation: overlays the hand area; resolves when the player taps Continue.
  UI.showBookDialog = function (title, text) {
    return new Promise((resolve) => {
      els.bookTitle.textContent = title;
      els.bookText.textContent = text;
      showLayer(els.bookLayer, true);
      els.bookBtn.focus({ preventScroll: true });
      const done = () => {
        els.bookBtn.removeEventListener('click', done);
        showLayer(els.bookLayer, false);
        resolve();
      };
      els.bookBtn.addEventListener('click', done);
    });
  };

  function showModal(html, buttonId) {
    return new Promise((resolve) => {
      els.modal.innerHTML = html;
      showLayer(els.modalLayer, true);
      const btn = document.getElementById(buttonId);
      btn.focus({ preventScroll: true });
      btn.addEventListener('click', function done() {
        btn.removeEventListener('click', done);
        showLayer(els.modalLayer, false);
        resolve();
      });
    });
  }

  // "Enjoying the game?": shown once, at the start of the third game. Resolves when the player taps Keep playing.
  // The tip button closes the dialog and scrolls to the Leave a Tip section below the game.
  UI.showEnjoyDialog = function () {
    const html =
      '<div class="enjoy">' +
      '<h3 class="sheet-title">Enjoying the game?</h3>' +
      '<p>A small contribution helps keep it online and new features in development. Tips only support the game.</p>' +
      '<p class="enjoy-actions"><a class="btn tip-btn enjoy-tip" href="#leave-tip">Leave a tip!</a></p>' +
      '<p class="enjoy-note">To leave feedback, navigate to the bottom of <a href="#faq-contact" class="enjoy-faq">FAQs</a>.</p>' +
      '<button id="enjoy-continue" class="btn" type="button">Keep playing</button>' +
      '</div>';
    const done = showModal(html, 'enjoy-continue');
    // Both links close this dialog and then scroll to the section they point at.
    $$('.enjoy-tip, .enjoy-faq', els.modal).forEach((link) => {
      link.addEventListener('click', (e) => {
        e.preventDefault();
        $('#enjoy-continue').click();
        UI.openHelpAt(link.classList.contains('enjoy-tip') ? 'leave-tip' : 'faqs', link.classList.contains('enjoy-tip') ? 'leave-tip' : 'faq-contact');
      });
    });
    const onKey = (e) => { if (e.key === 'Escape') $('#enjoy-continue').click(); };
    document.addEventListener('keydown', onKey);
    done.then(() => document.removeEventListener('keydown', onKey));
    return done;
  };

  // Colour key for the round points: green inside the zone, red when the Over count costs points, blue when the round caused a bounce (+100).
  // The scorecard's little target, shown after the name of each player who held the 0-2 zone.
  const ZONE_ICON = '<svg class="zone-ico" aria-hidden="true"><use href="#s-zone"/></svg>';

  const LEGEND =
    '<p class="sheet-legend">' +
    '<span><b class="sw inside">(+)</b>: In-Zone</span>' +
    '<span><b class="sw outside">(\u2212)</b>: Over</span>' +
    '<span><b class="sw bounce">(\u2212)</b>: Bounce +100</span>' +
    '</p>';

  UI.showRoundSummary = function (d) {
    const rows = d.rows
      .map(
        (r) =>
          '<tr><td class="who">' + r.name + (r.hasZone ? ZONE_ICON : '') + '</td><td>' + r.won + '</td><td>' + r.over +
          '</td><td class="' + (r.bounce ? 'bounce' : r.kind) + '">' + r.pointsText + '</td><td class="total">' + r.total + '</td></tr>'
      )
      .join('');
    const html =
      '<h3 class="sheet-title">Round ' + d.round + (d.game ? ' of game ' + d.game : '') + ' complete</h3>' +
      '<p class="sheet-sub">In-Zone: 0 clubs earns +30, 1 club earns +20, 2 clubs earns +10, and 6 clubs over costs -30.</p>' +
      '<table class="score-table"><thead><tr><th>Player</th><th>Zone</th><th>Over</th><th>Round</th><th>' + (d.game ? 'Game ' + d.game : 'Game') + '</th></tr></thead><tbody>' +
      rows + '</tbody></table>' +
      (d.note ? '<p class="sheet-note">' + d.note + '</p>' : '') +
      LEGEND +
      '<button id="modal-continue" class="btn" type="button">' + d.button + '</button>';
    return showModal(html, 'modal-continue');
  };

  UI.showFinal = function (d) {
    const rows = d.rows
      .map(
        (r) =>
          '<tr class="' + (r.place === 1 ? 'winner' : '') + '"><td><span class="place">' + ORDINAL[r.place] + '</span></td>' +
          '<td class="who">' + r.name + '</td>' +
          r.perRound.map((p) => '<td class="' + p.kind + '">' + p.text + '</td>').join('') +
          '<td class="total">' + r.total + ' <span class="thintxt">\u2663</span>' + r.clubs + '</td></tr>'
      )
      .join('');
    const head = d.columns.map((c) => '<th>' + c + '</th>').join('');
    const html =
      '<h3 class="sheet-title">Final Scoreboard</h3>' +
      '<p class="sheet-sub">' + d.headline + '</p>' +
      '<table class="score-table"><thead><tr><th></th><th>Player</th>' + head + '<th>Total</th></tr></thead><tbody>' +
      rows + '</tbody></table>' +
      (d.note ? '<p class="sheet-note">' + d.note + '</p>' : '') +
      (d.legend ? LEGEND : '') +
      '<button id="modal-continue" class="btn" type="button">Play Again</button>';
    return showModal(html, 'modal-continue');
  };

  root.ClubsUI = UI;
})(window);
