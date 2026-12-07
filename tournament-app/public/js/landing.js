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
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#demo">Live demo</a>
        </div>
        ${navMenuHTML([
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

    <main id="main">
      <section class="hero shell">
        <div class="reveal">
          <span class="eyebrow"><span class="dot"></span> Tournament operations, sorted</span>
          <h1>Run the tournament.<br>Not the <em>group chat</em>.</h1>
          <p class="lede">Create your cup, approve squads, draw groups, schedule every pitch and give each captain a code to follow their team. One link — no accounts, no spreadsheet chaos.</p>
          <p class="hero-slogan">Matchday &mdash; Where Every Game Matters.</p>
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
