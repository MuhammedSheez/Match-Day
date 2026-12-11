'use strict';

/* ==========================================================================
   Landing page
   ========================================================================== */

function renderLanding(options = {}) {
  const joinCode = options.join ? state.joinCode : '';
  const resumeHost = state.hostCode
    ? `<a class="btn btn-ghost btn-sm" href="#/host">${icon('layout')} Host dashboard</a>`
    : '';
  const resumeTeam = state.teamCode
    ? `<a class="btn btn-ghost btn-sm" href="#/team">${icon('shield')} My team</a>`
    : '';

  app.innerHTML = `
    <header class="site-header">
      <nav class="nav shell" aria-label="Primary">
        ${brandHTML()}
        <div class="nav-links">
          <a href="#season-01">Season 01</a>
          <a href="#/season/season-01/host">Season 01 Host</a>
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#demo">Live demo</a>
        </div>
        ${navMenuHTML([
          '<a href="#season-01">Season 01</a>',
          '<a href="#/season/season-01/host">Season 01 Host Portal</a>',
          '<a href="#features">Features</a>',
          '<a href="#how">How it works</a>',
          '<a href="#demo">Live demo</a>',
          '<a href="#create">Create a tournament</a>',
          state.hostCode ? '<a href="#/host">Host dashboard</a>' : '',
          state.teamCode ? '<a href="#/team">My team</a>' : ''
        ].filter(Boolean))}
        <div class="nav-actions">
          ${resumeHost}
          ${resumeTeam}
          <a class="btn btn-primary btn-sm" href="#create">Create a tournament</a>
        </div>
      </nav>
    </header>

    <main id="main" tabindex="-1">
      <section class="hero shell">
        <div class="reveal">
          <span class="eyebrow"><span class="dot"></span> Tournament operations, sorted</span>
          <h1>Run the tournament.<br>Not the <em>group chat</em>.</h1>
          <p class="hero-slogan">Matchday &mdash; Where Every Game Matters.</p>
          <p class="lede">Create your cup, approve squads, draw groups, schedule every pitch and give each captain a code to follow their team. One link - no accounts, no spreadsheet chaos.</p>
          <div class="hero-actions">
            <a class="btn btn-primary" href="#create">${icon('plus')} Create a tournament</a>
            <a class="btn btn-ghost" href="#join">${icon('key')} I have a team code</a>
          </div>
          <div class="hero-meta">
            <div><strong>2 min</strong><span>TO SET UP</span></div>
            <div><strong>No accounts</strong><span>CODES ONLY</span></div>
            <div><strong>Groups or knockout</strong><span>YOUR FORMAT</span></div>
          </div>
        </div>

        <div class="hero-board reveal reveal-late" aria-hidden="true">
          <span class="float-chip chip-a"><span class="dot"></span> Group A · Matchday 2</span>
          <span class="float-chip chip-b">${icon('pin')} North Pitch · <b>18:00</b></span>
          <div class="board-head">
            <div class="board-title">
              <span class="mini-mark">SC</span>
              <div>
                <strong>Summer Cup 2026</strong>
                <span>Group stage · 8 teams</span>
              </div>
            </div>
            <span class="badge live"><span class="dot"></span>Live</span>
          </div>
          <div class="board-match">
            <div class="board-match-top"><span>Group A · Round 2</span><span>67'</span></div>
            <div class="board-teams">
              <div class="board-team winner"><span class="dot-badge">FA</span> Falcons</div>
              <div class="board-score">3 - 1</div>
              <div class="board-team right"><span class="dot-badge">WO</span> Wolves</div>
            </div>
          </div>
          <div class="board-rows">
            <div class="board-row"><span><strong>Lions</strong> vs Eagles</span><span class="time">19:30</span></div>
            <div class="board-row"><span><strong>Sharks</strong> vs Tigers</span><span class="time">21:00</span></div>
          </div>
          <div class="board-code"><span>Your team code</span><code>LIONS</code></div>
        </div>
      </section>

      <section class="season-takeover" id="season-01" data-season-invite aria-labelledby="season-takeover-title">
        <img class="season-takeover-bg" src="/assets/matchday-cup-s01-stadium.jpg" alt="" width="1100" height="1466" loading="lazy" decoding="async">
        <div class="season-takeover-shade" aria-hidden="true"></div>
        <div class="season-takeover-glow" aria-hidden="true"></div>
        <div class="season-takeover-inner">
          <div class="season-takeover-copy">
            <div class="season-brand">
              <img class="season-logo" src="/assets/matchday-cup-s01-logo.png" alt="Matchday Cup Season 01" width="720" height="720" loading="lazy" decoding="async">
              <span class="season-status" data-season-status><span class="dot"></span> Season 01 · Provisional</span>
            </div>
            <p class="season-kicker"><span class="dot"></span> The inaugural competition</p>
            <h2 class="season-title" id="season-takeover-title">
              <span class="season-title-line">The first</span>
              <span class="season-title-line season-title-accent">Matchday Cup.</span>
            </h2>
            <p class="season-tagline" data-season-tagline>16 planned teams. 7-a-side football. One champion. Open to Indian players in Jeddah aged 16 or under.</p>
            <ul class="season-facts" aria-label="Season 01 format">
              <li><strong>16</strong><span>planned teams</span></li>
              <li><strong>7-a-side</strong><span>football</span></li>
              <li><strong>1</strong><span>champion</span></li>
            </ul>
            <div class="season-actions">
              <a class="btn btn-primary season-cta" data-season-apply href="#/season/season-01/apply">Apply as Captain ${icon('arrow')}</a>
              <a class="btn btn-ghost season-cta" data-season-portal href="#/season/season-01/captain">${icon('key')} Enter Captain's Portal</a>
              <a class="season-explore" data-season-explore href="#/season/season-01">Explore Season 01 <span aria-hidden="true">&rarr;</span></a>
            </div>
            <p class="season-provisional" data-season-note>Venue, dates, registration fees and physical prizes: to be announced.</p>
          </div>
          <div class="season-takeover-art" aria-hidden="true">
            <div class="season-art-frame">
              <img src="/assets/matchday-cup-s01-keyart.jpg" alt="" width="820" height="1093" loading="lazy" decoding="async">
              <span class="season-art-sheen"></span>
            </div>
            <img class="season-trophy" src="/assets/matchday-cup-s01-trophy.jpg" alt="" width="760" height="760" loading="lazy" decoding="async">
            <span class="season-orbit season-orbit-a"></span>
            <span class="season-orbit season-orbit-b"></span>
          </div>
        </div>
        <div class="season-new-strip">
          <span class="season-new-label">New on Matchday</span>
          <ul>
            <li>Season 01 applications</li>
            <li>Hashed captain codes</li>
            <li>Squad lock &amp; review</li>
            <li>Encrypted backups</li>
            <li>Conflict-free scheduling</li>
          </ul>
        </div>
      </section>

      <section class="shell" aria-label="Get started">
        <h2 class="sr-only">Get started</h2>
        <div class="entry-grid">
          <article class="entry-card accent-card reveal" id="create">
            <div class="entry-card-head">
              <div class="entry-icon">${icon('whistle')}</div>
              <span class="entry-tag hot">Host</span>
            </div>
            <h3>Create a tournament</h3>
            <p>Set the format now. You will get a private host code and a public code to share with captains.</p>
            <form data-form="create-tournament">
              <div class="field">
                <label for="tournament-name">Tournament name</label>
                <input id="tournament-name" name="name" required maxlength="80" placeholder="e.g. Ramadan Cup 2026" autocomplete="off">
              </div>
              <div class="form-row">
                <div class="field">
                  <label for="tournament-format">Format</label>
                  <select id="tournament-format" name="format">
                    <option value="groups_knockout">Groups + knockout</option>
                    <option value="knockout">Knockout only</option>
                  </select>
                  <span class="field-hint" data-create-format-hint>Group tables first, then the top teams advance to the knockout bracket.</span>
                </div>
                <div class="field" style="justify-content:flex-end">
                  <button class="btn btn-primary btn-block" type="submit">Create tournament</button>
                </div>
              </div>
              <p class="form-note">You stay in control. Captains submit teams, you approve them.</p>
            </form>
          </article>

          <article class="entry-card reveal" id="join">
            <div class="entry-card-head">
              <div class="entry-icon">${icon('key')}</div>
              <span class="entry-tag">Team</span>
            </div>
            <h3>Join as a captain</h3>
            <p>Use the public tournament code from your host to register your team. You will get your own team code.</p>
            <form data-form="join-team">
              <div class="form-row">
                <div class="field">
                  <label for="join-public-code">Tournament code</label>
                  <input id="join-public-code" name="publicCode" required maxlength="20" placeholder="CUP-XXXX" value="${esc(joinCode)}" autocomplete="off" autocapitalize="characters">
                </div>
                <div class="field">
                  <label for="join-team-name">Team name</label>
                  <input id="join-team-name" name="teamName" required maxlength="60" placeholder="e.g. Falcons" autocomplete="organization">
                </div>
              </div>
              <div class="form-row">
                <div class="field">
                  <label for="join-captain">Captain name</label>
                  <input id="join-captain" name="captainName" maxlength="80" placeholder="Your name" autocomplete="name">
                </div>
                <div class="field">
                  <label for="join-phone">Phone (optional)</label>
                  <input id="join-phone" name="captainPhone" maxlength="30" placeholder="+966 …" autocomplete="tel">
                </div>
              </div>
              <details style="border:1px solid var(--line);border-radius:10px;padding:10px 12px">
                <summary class="small muted" style="cursor:pointer">Add your squad now (optional)</summary>
                <div class="field" style="margin-top:10px">
                  <label for="join-squad">One player per line</label>
                  <textarea id="join-squad" name="squad" rows="4" placeholder="Yousef | 1 | GK&#10;Karim | 7 | FW&#10;Sami | 10 | MF"></textarea>
                  <span class="field-hint">Name | shirt number | position</span>
                </div>
              </details>
              <button class="btn btn-ghost btn-block" type="submit">${icon('arrow')} Submit team for approval</button>
              <p class="form-note" style="text-align:center">Already have a team code? <a class="link" href="#/team">Open your team page</a></p>
            </form>
          </article>
        </div>
      </section>

      <section class="section shell" id="features">
        <div class="section-head reveal">
          <div>
            <span class="kicker">Everything in one place</span>
            <h2 style="margin-top:12px">Built for the person holding the whistle.</h2>
          </div>
          <p>Amateur tournaments deserve proper tools. Matchday handles the admin so you can focus on the football.</p>
        </div>
        <div class="feature-grid">
          <article class="feature reveal">
            <div class="feature-icon">${icon('bracket')}</div>
            <h3>Group draws that just work</h3>
            <p>Shuffle approved teams into balanced groups with one click. Move a team by hand whenever you need to.</p>
          </article>
          <article class="feature reveal">
            <div class="feature-icon">${icon('calendar')}</div>
            <h3>Fixtures and venues</h3>
            <p>Generate round-robin fixtures, add pitches, set kickoff times and auto-schedule the whole matchday.</p>
          </article>
          <article class="feature reveal">
            <div class="feature-icon">${icon('users')}</div>
            <h3>Squad approvals</h3>
            <p>Captains submit their squad. You review, approve or reject. No more names sent in three different chats.</p>
          </article>
          <article class="feature reveal">
            <div class="feature-icon">${icon('ball')}</div>
            <h3>Live tables</h3>
            <p>Enter a score and the group table recalculates instantly — points, goal difference and qualification spots.</p>
          </article>
          <article class="feature reveal">
            <div class="feature-icon">${icon('trophy')}</div>
            <h3>Auto-advancing bracket</h3>
            <p>Qualifiers feed straight into the quarter-finals, semis and final. Winners move on automatically.</p>
          </article>
          <article class="feature reveal">
            <div class="feature-icon">${icon('key')}</div>
            <h3>Codes, not accounts</h3>
            <p>Every captain gets a short team code. They open one link and see their next match, time, pitch and table.</p>
          </article>
        </div>
      </section>

      <section class="section shell" id="how">
        <div class="section-head reveal">
          <div>
            <span class="kicker">How it works</span>
            <h2 style="margin-top:12px">Three steps to matchday.</h2>
          </div>
        </div>
        <div class="steps">
          <article class="step reveal">
            <h3>Create and share</h3>
            <p>Name the tournament, choose groups or knockout, then send captains your public code or invite link.</p>
          </article>
          <article class="step reveal">
            <h3>Approve and draw</h3>
            <p>Captains submit teams and squads. Approve them, draw the groups and generate the fixtures.</p>
          </article>
          <article class="step reveal">
            <h3>Schedule and score</h3>
            <p>Set venues and kickoff times, then enter results. Tables and brackets update themselves.</p>
          </article>
        </div>
      </section>

      <section class="section shell" id="demo">
        <h2 class="sr-only">Live demo</h2>
        <div class="demo-band reveal">
          <div>
            <span class="kicker">Live demo</span>
            <h3 style="margin-top:12px">Take the Jeddah Summer Cup for a spin.</h3>
            <p>A ready-made tournament with 8 teams, two groups, played results, pending entries and scheduled fixtures. Open it as the host, a captain, or a public visitor.</p>
          </div>
          <div class="demo-actions">
            <button type="button" class="btn btn-primary" data-action="demo-host">${icon('whistle')} Open demo as host <small>DEMO-HOST</small></button>
            <button type="button" class="btn btn-ghost" data-action="demo-team">${icon('key')} Demo captain view <small>LIONS</small></button>
            <button type="button" class="btn btn-ghost" data-action="demo-public">${icon('external')} Public tournament page <small>DEMO-CUP</small></button>
          </div>
        </div>
      </section>
    </main>

    ${footerHTML('Tournament HQ for people who actually run the games.')}`;

  if (options.join) {
    setTimeout(() => {
      const join = document.getElementById('join');
      if (join) {
        const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        join.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' });
      }
      const input = document.getElementById('join-team-name');
      if (input) input.focus({ preventScroll: true });
    }, 140);
  }

  setupLandingReveals();
  setupHeroMotion();
  hydrateSeasonInvite();
}

/* Pointer-driven parallax for the fixture board. Disabled for touch and
   reduced-motion users, and throttled to one frame at a time. */
function setupHeroMotion() {
  const hero = app.querySelector('.hero');
  const board = hero && hero.querySelector('.hero-board');
  if (!hero || !board) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  let frame = 0;
  hero.addEventListener('pointermove', (event) => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const rect = hero.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      board.style.setProperty('--hb-ry', (px * 7).toFixed(2) + 'deg');
      board.style.setProperty('--hb-rx', (-py * 6).toFixed(2) + 'deg');
    });
  }, { passive: true });

  hero.addEventListener('pointerleave', () => {
    board.style.setProperty('--hb-ry', '0deg');
    board.style.setProperty('--hb-rx', '0deg');
  });
}

/* --------------------------------------------------------------------------
   Season 01 homepage takeover
   The section renders in a safe provisional state, then upgrades itself from
   the public season API. Administrators can hide or reword it from the
   Season 01 settings tab; no source change is needed.
   -------------------------------------------------------------------------- */
let seasonInviteToken = 0;

function splitSeasonHeadline(text) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [String(text || '').trim(), ''];
  const mid = Math.ceil(words.length / 2);
  return [words.slice(0, mid).join(' '), words.slice(mid).join(' ')];
}

async function hydrateSeasonInvite() {
  const section = app.querySelector('[data-season-invite]');
  if (!section) return;
  const token = ++seasonInviteToken;
  setupSeasonInviteAnimation(section);

  let season = null;
  try {
    const data = await api('/season');
    season = data && data.season;
  } catch {
    // Keep the static, provisional invitation if the API is unavailable.
  }
  if (token !== seasonInviteToken || !section.isConnected) return;

  const invitation = (season && season.invitation) || {};
  const seasonSlug = (season && season.slug) || 'season-01';
  if (season && invitation.enabled === false) {
    section.remove();
    app.querySelectorAll('a[href="#season-01"]').forEach((link) => {
      link.href = '#/season/' + seasonSlug;
    });
    return;
  }
  if (!season) return;

  const slug = seasonSlug;
  const headline = splitSeasonHeadline(invitation.headline || 'The inaugural Matchday Cup');
  const lines = section.querySelectorAll('.season-title-line');
  if (lines[0]) lines[0].textContent = headline[0];
  if (lines[1]) lines[1].textContent = headline[1];

  const tagline = section.querySelector('[data-season-tagline]');
  if (tagline && invitation.tagline) tagline.textContent = invitation.tagline;

  const teamLimitFact = section.querySelector('.season-facts strong');
  const teamLimit = Number(season.teamLimit || 16);
  if (teamLimitFact && teamLimit > 0) teamLimitFact.textContent = String(teamLimit);

  const note = section.querySelector('[data-season-note]');
  if (note) note.textContent = invitation.note || 'Venue, dates, registration fees and physical prizes: to be announced.';

  const status = section.querySelector('[data-season-status]');
  const apply = section.querySelector('[data-season-apply]');
  const portal = section.querySelector('[data-season-portal]');
  const explore = section.querySelector('[data-season-explore]');
  if (portal) {
    if (season.captainPortalEnabled) {
      portal.href = '#/season/' + slug + '/captain';
      portal.innerHTML = icon('key') + " Enter Captain's Portal";
      portal.classList.remove('is-closed');
      portal.removeAttribute('aria-disabled');
      portal.removeAttribute('title');
    } else {
      portal.href = '#/season/' + slug;
      portal.innerHTML = icon('key') + ' Captain portal opens soon';
      portal.classList.add('is-closed');
      portal.removeAttribute('aria-disabled');
      portal.title = 'The captain portal opens when the organizer enables it.';
    }
  }
  if (explore) explore.href = '#/season/' + slug;

  let label = 'Season 01';
  let stateClass = 'is-provisional';
  if (season.status === 'completed') {
    label = 'Season 01 · Completed';
    stateClass = 'is-closed';
  } else if (!season.published) {
    label = 'Season 01 · Coming soon';
    stateClass = 'is-soon';
  } else if (season.canApply) {
    label = 'Season 01 · Applications open';
    stateClass = 'is-open';
  } else if (season.applicationsPhase === 'soon') {
    label = 'Season 01 · Applications opening soon';
    stateClass = 'is-soon';
  } else {
    label = 'Season 01 · Applications closed';
    stateClass = 'is-closed';
  }
  if (status) {
    status.className = 'season-status ' + stateClass;
    status.innerHTML = '<span class="dot"></span> ' + esc(label);
  }
  section.dataset.state = stateClass.replace('is-', '');
  if (apply) {
    if (season.canApply) {
      apply.href = '#/season/' + slug + '/apply';
      apply.innerHTML = 'Apply as Captain ' + icon('arrow');
      apply.classList.remove('is-closed');
      apply.removeAttribute('aria-disabled');
      apply.removeAttribute('title');
    } else {
      apply.href = '#/season/' + slug;
      const soon = season.applicationsPhase === 'soon';
      apply.innerHTML = (soon ? 'Applications Opening Soon ' : 'Applications closed ') + icon('arrow');
      apply.classList.add('is-closed');
      apply.removeAttribute('aria-disabled');
      apply.title = soon ? 'Captain applications are opening soon. Open Season 01 for details.' : 'Applications are currently closed. Open Season 01 for details.';
    }
  }
}

function setupSeasonInviteAnimation(section) {
  if (!section || section.dataset.animated === '1') return;
  section.dataset.animated = '1';
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduceMotion || !('IntersectionObserver' in window)) {
    section.classList.add('season-live');
    return;
  }

  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      section.classList.add('season-live');
      observer.disconnect();
    }
  }, { threshold: 0.16 });
  observer.observe(section);

  let frame = 0;
  section.addEventListener('pointermove', (event) => {
    if (!section.classList.contains('season-live') || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const rect = section.getBoundingClientRect();
      const px = (event.clientX - rect.left) / rect.width - 0.5;
      const py = (event.clientY - rect.top) / rect.height - 0.5;
      section.style.setProperty('--season-px', px.toFixed(3));
      section.style.setProperty('--season-py', py.toFixed(3));
    });
  }, { passive: true });
  section.addEventListener('pointerleave', () => {
    section.style.setProperty('--season-px', '0');
    section.style.setProperty('--season-py', '0');
  });
}

/* Scroll-in reveals for the landing page. The hidden state is only applied
   once this script is ready, so content stays visible without JavaScript. */
let landingRevealObserver = null;

function setupLandingReveals() {
  if (landingRevealObserver) {
    landingRevealObserver.disconnect();
    landingRevealObserver = null;
  }

  const root = document.documentElement;
  const items = app.querySelectorAll('.reveal');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!items.length || reduceMotion || !('IntersectionObserver' in window)) {
    root.classList.remove('js-reveal');
    items.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  root.classList.add('js-reveal');
  landingRevealObserver = new IntersectionObserver((entries, observer) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      el.classList.add('is-visible');
      observer.unobserve(el);

      // Once the fade-in finishes, drop the reveal classes so the element's
      // own hover/interaction transitions (cards, buttons) take over again.
      const settle = () => {
        el.removeEventListener('transitionend', onEnd);
        el.classList.remove('reveal', 'reveal-late', 'is-visible');
      };
      const onEnd = (event) => {
        if (event.target === el && event.propertyName === 'opacity') settle();
      };
      el.addEventListener('transitionend', onEnd);
      setTimeout(settle, 1400);
    }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });

  items.forEach((el) => landingRevealObserver.observe(el));
}
