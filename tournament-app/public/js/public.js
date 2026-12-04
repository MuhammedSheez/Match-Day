'use strict';

/* ==========================================================================
   Public tournament page
   ========================================================================== */

async function renderPublic(publicCode) {
  const code = String(publicCode || '').trim();
  if (!code) {
    location.hash = '#/';
    return;
  }
  state.pubCode = code;
  app.innerHTML = bootScreen('Loading the tournament…');
  try {
    state.pub = await api(`/tournaments/${encodeURIComponent(code)}`);
  } catch (err) {
    state.pub = null;
    app.innerHTML = errorScreen('Tournament not found', err.status === 404 ? 'No tournament matches that public code. Check the link with your host.' : err.message);
    return;
  }
  renderPublicPage();
}

function publicInfoPanelHTML(view) {
  const tournament = view.tournament;
  const approved = view.teams.length;
  const played = view.matches.filter((match) => match.status === 'finished').length;
  return `<section class="panel">
    <div class="panel-head"><div><h2>Tournament info</h2><p>Everything at a glance.</p></div></div>
    <div class="stack" style="gap:10px">
      <div class="row spread gap-10"><span class="small muted">Format</span><span class="small bold">${esc(formatLabel(tournament.format))}</span></div>
      <div class="row spread gap-10"><span class="small muted">Status</span>${statusBadge(tournament.status)}</div>
      <div class="row spread gap-10"><span class="small muted">Teams</span><span class="small bold">${approved} approved</span></div>
      <div class="row spread gap-10"><span class="small muted">Matches played</span><span class="small bold">${played} / ${view.matches.length}</span></div>
      <div class="row spread gap-10"><span class="small muted">Venues</span><span class="small bold">${view.venues.length}</span></div>
      ${tournament.format === 'groups_knockout' ? `<div class="row spread gap-10"><span class="small muted">Qualify per group</span><span class="small bold">Top ${tournament.qualifiersPerGroup}</span></div>` : ''}
    </div>
    ${view.venues.length ? `<div class="section-title"><h2>Venues</h2></div>
      <div class="stack" style="gap:8px">
        ${view.venues.map((venue) => `<div class="row gap-8">
          <span class="pin" style="width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:var(--accent-dim);color:var(--accent);flex:none">${icon('pin')}</span>
          <div style="min-width:0"><strong class="small" style="font-weight:500">${esc(venue.name)}</strong>${venue.address ? `<div class="tiny muted-2">${esc(venue.address)}</div>` : ''}</div>
        </div>`).join('')}
      </div>` : ''}
    <div class="section-title"><h2>Get involved</h2></div>
    <div class="stack" style="gap:8px">
      ${tournament.status === 'completed'
        ? `<p class="small muted" style="line-height:1.6">Registration is closed because this tournament is complete.</p>
           <a class="btn btn-ghost btn-block" href="#/team">${icon('key')} I have a team code</a>`
        : `<a class="btn btn-primary btn-block" href="#/join/${encodeURIComponent(tournament.publicCode)}">${icon('plus')} Register a team</a>
           <a class="btn btn-ghost btn-block" href="#/team">${icon('key')} I have a team code</a>`}
    </div>
  </section>`;
}

function publicGroupSection(view) {
  if (view.tournament.format !== 'groups_knockout') return '';
  const groups = view.groups.filter((group) => group.teams.length);
  if (!groups.length) return '';
  return `<section class="public-section" id="standings">
    <div class="section-head" style="margin-bottom:16px">
      <div>
        <span class="kicker">Group stage</span>
        <h2 style="font-size:clamp(1.4rem,2.6vw,1.9rem);margin-top:8px">Standings</h2>
      </div>
      <p class="small muted">Top ${view.tournament.qualifiersPerGroup} per group qualify for the knockout.</p>
    </div>
    <div class="group-grid">
      ${groups.map((group) => `<section class="group-card">
        <div class="group-card-head">
          <h3>Group ${esc(group.name)}</h3>
          <span class="meta">${pluralize(group.teams.length, 'team')}</span>
        </div>
        ${standingsTable(group, { qualifyCount: view.tournament.qualifiersPerGroup })}
      </section>`).join('')}
    </div>
  </section>`;
}

function publicFixtureSection(view) {
  const matches = view.matches.filter((match) => match.status !== 'bye').sort((a, b) => {
    const at = a.kickoff ? new Date(a.kickoff).getTime() : Infinity;
    const bt = b.kickoff ? new Date(b.kickoff).getTime() : Infinity;
    return at - bt;
  });
  return `<section class="public-section" id="fixtures">
    <div class="section-head" style="margin-bottom:16px">
      <div>
        <span class="kicker">Schedule</span>
        <h2 style="font-size:clamp(1.4rem,2.6vw,1.9rem);margin-top:8px">Fixtures &amp; results</h2>
      </div>
      <span class="badge">${pluralize(matches.length, 'match')}</span>
    </div>
    ${matches.length ? groupedPublicMatchesHTML(matches) : emptyState({
      iconName: 'calendar',
      title: 'No fixtures yet',
      message: 'The host has not published the schedule. Check back soon.'
    })}
  </section>`;
}

function groupedPublicMatchesHTML(matches) {
  const groups = new Map();
  for (const match of matches) {
    const key = match.kickoff ? dateKey(match.kickoff) : 'tbc';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(match);
  }
  return Array.from(groups.entries()).map(([, list]) => {
    const sample = list.find((match) => match.kickoff);
    return `<div class="match-date-head">${esc(sample ? dateHeading(sample.kickoff) : 'Kickoff time to be confirmed')}</div>
      <div class="match-list">${list.map((match) => matchCardHTML(match)).join('')}</div>`;
  }).join('');
}

function publicTeamsSection(view) {
  const teams = view.teams.filter((team) => team.status === 'approved');
  if (!teams.length) return '';
  return `<section class="public-section">
    <div class="section-head" style="margin-bottom:16px">
      <div>
        <span class="kicker">Competitors</span>
        <h2 style="font-size:clamp(1.4rem,2.6vw,1.9rem);margin-top:8px">Teams</h2>
      </div>
      <span class="badge">${teams.length} approved</span>
    </div>
    <div class="team-grid">
      ${teams.map((team) => `<article class="team-card">
        <div class="team-card-head">
          ${avatarHTML(team.name)}
          <div class="name">
            <h3>${esc(team.name)}</h3>
            <div class="captain">${team.captainName ? 'Capt. ' + esc(team.captainName) : 'Captain not listed'}</div>
          </div>
        </div>
        <div class="row gap-6 wrap">
          ${team.group ? `<span class="badge group">Group ${esc(team.group)}</span>` : '<span class="badge">Knockout</span>'}
          <span class="badge">${pluralize(team.players.length, 'player')}</span>
        </div>
      </article>`).join('')}
    </div>
  </section>`;
}

function renderPublicPage() {
  const view = state.pub;
  if (!view) {
    location.hash = '#/';
    return;
  }
  const tournament = view.tournament;
  const registrationOpen = tournament.status !== 'completed';
  const nextMatches = view.matches
    .filter((match) => match.status === 'scheduled' || match.status === 'live')
    .sort((a, b) => {
      const at = a.kickoff ? new Date(a.kickoff).getTime() : Infinity;
      const bt = b.kickoff ? new Date(b.kickoff).getTime() : Infinity;
      return at - bt;
    })
    .slice(0, 3);

  app.innerHTML = `
    <header class="site-header">
      <nav class="nav shell" aria-label="Primary">
        ${brandHTML()}
        <div class="nav-links">
          <a href="#fixtures" data-scroll="fixtures">Fixtures</a>
          ${tournament.format === 'groups_knockout' ? '<a href="#standings" data-scroll="standings">Standings</a>' : ''}
          <a href="#bracket" data-scroll="bracket">Bracket</a>
          <a href="#teams" data-scroll="teams">Teams</a>
        </div>
        ${navMenuHTML([
          '<a href="#fixtures" data-scroll="fixtures">Fixtures</a>',
          tournament.format === 'groups_knockout' ? '<a href="#standings" data-scroll="standings">Standings</a>' : '',
          '<a href="#bracket" data-scroll="bracket">Bracket</a>',
          '<a href="#teams" data-scroll="teams">Teams</a>',
          registrationOpen ? `<a href="#/join/${encodeURIComponent(tournament.publicCode)}">Register a team</a>` : '',
          '<a href="#/team">I have a team code</a>'
        ].filter(Boolean))}
        <div class="nav-actions">
          <a class="btn btn-ghost btn-sm" href="#/team">${icon('key')} Team code</a>
          ${registrationOpen ? `<a class="btn btn-primary btn-sm" href="#/join/${encodeURIComponent(tournament.publicCode)}">Register team</a>` : ''}
        </div>
      </nav>
    </header>

    <main id="main">
      <section class="public-hero shell">
        <div class="row gap-8 wrap">
          ${statusBadge(tournament.status)}
          <span class="badge">${esc(formatLabel(tournament.format))}</span>
          <button class="chip" type="button" data-action="refresh-public" title="Refresh">${icon('refresh')} Refresh</button>
        </div>
        <h1>${esc(tournament.name)}</h1>
        <div class="meta">
          <span>${icon('users')} ${pluralize(view.teams.length, 'team')}</span>
          <span>·</span>
          <span>${icon('calendar')} ${pluralize(view.matches.length, 'match')}</span>
          ${view.venues.length ? `<span>·</span><span>${icon('pin')} ${view.venues.map((venue) => esc(venue.name)).join(', ')}</span>` : ''}
        </div>
        <div class="row gap-8 wrap" style="margin-top:22px">
          <a class="btn btn-primary btn-sm" href="#fixtures" data-scroll="fixtures">View fixtures</a>
          ${tournament.format === 'groups_knockout' ? '<a class="btn btn-ghost btn-sm" href="#standings" data-scroll="standings">Group tables</a>' : ''}
          <a class="btn btn-ghost btn-sm" href="#bracket" data-scroll="bracket">Knockout bracket</a>
        </div>
      </section>

      <div class="shell public-grid">
        <div>
          ${nextMatches.length ? `<section class="public-section">
            <div class="panel-head" style="margin-bottom:12px">
              <div><h2 style="font-size:1.15rem">Next up</h2><p>Upcoming kickoffs at this tournament.</p></div>
            </div>
            <div class="match-list">${nextMatches.map((match) => matchCardHTML(match)).join('')}</div>
          </section>` : ''}

          ${publicGroupSection(view)}
          ${publicFixtureSection(view)}

          <section class="public-section" id="bracket">
            <div class="section-head" style="margin-bottom:16px">
              <div>
                <span class="kicker">Knockout</span>
                <h2 style="font-size:clamp(1.4rem,2.6vw,1.9rem);margin-top:8px">Knockout bracket</h2>
              </div>
              ${view.bracket ? `<span class="badge group">${pluralize(view.bracket.rounds.length, 'round')}</span>` : ''}
            </div>
            ${view.bracket ? `<div class="panel" style="padding:16px 18px 6px">
              ${championBannerHTML(view.bracket, view.teams)}
              ${bracketHTML(view.bracket)}
            </div>` : emptyState({
              iconName: 'bracket',
              title: 'Bracket not published yet',
              message: tournament.format === 'knockout'
                ? 'The host is still putting the knockout together. Check back after registration closes.'
                : 'The knockout bracket appears once the group stage is complete.'
            })}
          </section>

          <div id="teams">${publicTeamsSection(view)}</div>
        </div>

        <aside class="stack" style="gap:18px">
          ${publicInfoPanelHTML(view)}
          <section class="panel">
            <div class="panel-head"><div><h2>Host controls everything</h2><p>This page is read-only.</p></div></div>
            <p class="small muted" style="line-height:1.65">Teams and results are managed by the tournament host. If something looks wrong, contact your host with the tournament code <span class="mono accent">${esc(tournament.publicCode)}</span>.</p>
            <a class="btn btn-ghost btn-block" style="margin-top:14px" href="#/">${icon('ball')} About Matchday</a>
          </section>
        </aside>
      </div>
    </main>

    ${footerHTML(`${tournament.name} · Public code ${tournament.publicCode}`)}`;
}
