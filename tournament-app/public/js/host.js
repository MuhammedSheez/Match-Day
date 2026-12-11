'use strict';

/* ==========================================================================
   Host: login, dashboard shell, overview
   ========================================================================== */

async function renderHost() {
  if (!state.hostCode) {
    renderHostLogin();
    return;
  }
  if (!state.host) {
    app.innerHTML = bootScreen('Opening your tournament…');
    const ok = await loadHost({ silent: true });
    if (!ok) {
      renderHostLogin('That host code is no longer valid. Enter it again or create a new tournament.');
      return;
    }
  }
  renderHostDashboard();
}

function renderHostLogin(message = '') {
  app.innerHTML = `<div class="auth-wrap">
    <div class="auth-card">
      ${brandHTML()}
      <span class="kicker">Host Portal</span>
      <h1 style="margin-top:12px">Your tournament command center</h1>
      <p>Review teams, build fixtures, update scores and keep every captain on the same page. Enter the private host code you saved when the tournament was created.</p>
      ${message ? `<div class="warning-box" style="margin-bottom:16px">${icon('alert')}<span>${esc(message)}</span></div>` : ''}
      <form data-form="host-lookup">
        <div class="field">
          <label for="host-code">Host code</label>
          <input id="host-code" name="code" required maxlength="24" placeholder="HOST-XXXX" autocomplete="off" autocapitalize="characters" autofocus>
        </div>
        <button class="btn btn-primary btn-block" type="submit">${icon('arrow')} Open dashboard</button>
      </form>
      <div class="host-login-points">
        <div><span>${icon('users')}</span><strong>Approve teams</strong><small>Review captains and squads</small></div>
        <div><span>${icon('calendar')}</span><strong>Run matchday</strong><small>Schedule pitches and scores</small></div>
        <div><span>${icon('shield')}</span><strong>Share safely</strong><small>Keep host access private</small></div>
      </div>
      <div class="fineprint">
        Want to look around first? <button type="button" class="link" data-action="demo-host" style="border:0;background:none;padding:0;font:inherit">Open the demo tournament</button>
        <br>No tournament yet? <a class="link" href="#/">Create one</a>
      </div>
      ${authCreditHTML()}
    </div>
  </div>`;
}

function hostTabs(view) {
  const tabs = [
    { id: 'overview', label: 'Overview', icon: 'layout' },
    { id: 'season', label: 'Season 01', icon: 'trophy' },
    { id: 'teams', label: 'Teams', icon: 'users' }
  ];
  if (view.tournament.format === 'groups_knockout') {
    tabs.push({ id: 'groups', label: 'Groups', icon: 'grid' });
  }
  tabs.push(
    { id: 'matches', label: 'Matches', icon: 'calendar' },
    { id: 'bracket', label: 'Bracket', icon: 'bracket' },
    { id: 'settings', label: 'Settings', icon: 'settings' }
  );
  return tabs;
}

function renderHostDashboard() {
  const view = state.host;
  if (!view) {
    renderHostLogin();
    return;
  }
  const tabs = hostTabs(view);
  if (!tabs.some((tab) => tab.id === state.hostTab)) state.hostTab = 'overview';
  const pending = view.teams.filter((team) => team.status === 'pending').length;
  const approved = view.teams.filter((team) => team.status === 'approved').length;
  const played = view.matches.filter((match) => match.status === 'finished').length;
  const tournament = view.tournament;
  const publicHref = `#/t/${encodeURIComponent(tournament.publicCode)}`;

  const subtitleBits = [
    pluralize(approved, 'team'),
    tournament.format === 'groups_knockout' ? pluralize(view.groups.filter((group) => group.teams.length).length, 'group') : 'Knockout format',
    `${played}/${view.matches.length} played`
  ];

  app.innerHTML = `<div class="dash">
    <aside class="sidebar">
      ${brandHTML()}
      <div class="side-tournament">
       <div>
         <div class="label">Active tournament</div>
          <div class="side-name">${esc(tournament.name)}</div>
        </div>
        <div class="meta">${statusBadge(tournament.status)}</div>
      </div>
       <div class="side-section-label">Manage tournament</div>
       <nav class="tab-nav" aria-label="Host sections">
        ${tabs.map((tab) => `<button type="button" class="tab-btn ${state.hostTab === tab.id ? 'active' : ''}" data-action="host-tab" data-tab="${tab.id}">
          ${icon(tab.icon)}
          <span>${tab.label}</span>
          ${tab.id === 'teams' && pending ? `<span class="count">${pending}</span>` : ''}
        </button>`).join('')}
      </nav>
      <div class="sidebar-bottom">
        <a class="side-link" href="${publicHref}" target="_blank" rel="noopener">${icon('external')} Public tournament page</a>
        <button type="button" class="side-link" data-action="copy-invite">${icon('link')} Copy captain invite</button>
        <button type="button" class="side-link" data-action="logout-host">${icon('logout')} Leave dashboard</button>
      </div>
    </aside>

    <main class="dash-main" id="main" tabindex="-1">
       <header class="dash-head">
         <div class="dash-title">
           <div class="dash-context"><span class="kicker">Host Portal</span><span class="badge">Private workspace</span></div>
           <div class="row gap-10 wrap">${statusBadge(tournament.status)}<span class="badge">${esc(formatLabel(tournament.format))}</span></div>
          <h1>${esc(tournament.name)}</h1>
          <span class="sub">${subtitleBits.join(' · ')}</span>
        </div>
        <div class="dash-actions">
          <button type="button" class="btn-icon" data-action="refresh-host" title="Refresh data" aria-label="Refresh data">${icon('refresh')}</button>
          ${navMenuHTML([
            `<a href="${publicHref}" target="_blank" rel="noopener">Public tournament page</a>`,
            '<button type="button" data-action="copy-invite">Copy captain invite</button>',
            '<button type="button" data-action="logout-host">Leave dashboard</button>'
          ], 'Actions', 'dash-more')}
          <a class="btn btn-ghost btn-sm" href="${publicHref}" target="_blank" rel="noopener">${icon('external')} Public page</a>
          <button type="button" class="btn btn-primary btn-sm" data-action="copy-invite">${icon('link')} Copy invite</button>
        </div>
      </header>
      <div id="tab-content">${hostTabContent(view)}</div>
      <footer class="dash-footer">${creditHTML(tournament.name)}</footer>
    </main>
  </div>`;
}

function hostTabContent(view) {
  switch (state.hostTab) {
    case 'season': return hostSeasonTab(view);
    case 'teams': return hostTeamsTab(view);
    case 'groups': return hostGroupsTab(view);
    case 'matches': return hostMatchesTab(view);
    case 'bracket': return hostBracketTab(view);
    case 'settings': return hostSettingsTab(view);
    default: return hostOverviewTab(view);
  }
}

function hostSeasonTab() {
  return `<section class="panel" id="host-season-wrap">
    <div class="panel-head" style="margin-bottom:14px">
      <div><h2>Matchday Cup — Season 01</h2><p>Season 01 has its own private control board.</p></div>
      <span class="badge">Separate board</span>
    </div>
    <div class="notice-box" style="margin-bottom:16px">
      Applications, squads, captain codes, announcements and Season 01 settings live on the dedicated Season 01 host board. Tournament host codes cannot open it — use the Season 01 host code.
    </div>
    <div class="row gap-10 wrap">
      <a class="btn btn-primary" href="#/season/season-01/host">${icon('trophy')} Open Season 01 host board</a>
      <a class="btn btn-ghost" href="#/season/season-01">${icon('external')} View public Season 01 page</a>
    </div>
  </section>`;
}

function checkItemHTML({ done, title, sub, action }) {
  return `<div class="check-item ${done ? 'done' : ''}">
    <span class="check-dot">${done ? '✓' : ''}</span>
    <div class="check-body">
      <div class="check-title">${esc(title)}</div>
      <div class="check-sub">${esc(sub)}</div>
    </div>
    ${!done && action ? `<div class="check-action">${action}</div>` : ''}
  </div>`;
}

function hostOverviewTab(view) {
  const tournament = view.tournament;
  const approved = view.teams.filter((team) => team.status === 'approved');
  const pending = view.teams.filter((team) => team.status === 'pending');
  const finished = view.matches.filter((match) => match.status === 'finished');
  const groupMatches = view.matches.filter((match) => match.stage === 'group');
  const knockoutMatches = view.matches.filter((match) => match.stage !== 'group');
  const playableMatches = view.matches.filter((match) => match.status !== 'bye');
  const groupsDrawn = view.groups.some((group) => group.teams.length > 0);
  const allScheduled = playableMatches.length > 0 && playableMatches.every((match) => match.kickoff);
  const upcoming = view.matches
    .filter((match) => match.status === 'scheduled' || match.status === 'live')
    .sort((a, b) => {
      const at = a.kickoff ? new Date(a.kickoff).getTime() : Infinity;
      const bt = b.kickoff ? new Date(b.kickoff).getTime() : Infinity;
      return at - bt;
    })
    .slice(0, 4);
  const bracketDone = Boolean(view.bracket);
  const finalDone = Boolean(view.bracket && view.bracket.champion);
  const isGroups = tournament.format === 'groups_knockout';

  const checklist = [
    {
      done: view.venues.length > 0,
      title: 'Add your venues',
      sub: view.venues.length ? `${pluralize(view.venues.length, 'venue')} ready` : 'Pitches, grounds or addresses',
      action: `<button type="button" class="btn btn-ghost btn-xs" data-action="host-tab" data-tab="settings">Add venue</button>`
    },
    {
      done: approved.length >= 2,
      title: 'Approve your teams',
      sub: `${approved.length} approved${pending.length ? ` · ${pending.length} waiting` : ''}`,
      action: `<button type="button" class="btn btn-ghost btn-xs" data-action="host-tab" data-tab="teams">Review teams</button>`
    }
  ];

  if (isGroups) {
    checklist.push({
      done: groupsDrawn,
      title: 'Draw the groups',
      sub: groupsDrawn ? view.groups.filter((group) => group.teams.length).map((group) => `Group ${group.name}`).join(' · ') : 'Shuffle approved teams into groups',
      action: `<button type="button" class="btn btn-ghost btn-xs" data-action="draw-groups">Draw groups</button>`
    });
    checklist.push({
      done: groupMatches.length > 0,
      title: 'Generate group fixtures',
      sub: groupMatches.length ? pluralize(groupMatches.length, 'group match') : 'Every team plays everyone in its group',
      action: `<button type="button" class="btn btn-ghost btn-xs" data-action="generate-fixtures">Generate</button>`
    });
  } else {
    checklist.push({
      done: bracketDone,
      title: 'Generate the bracket',
      sub: bracketDone ? `${pluralize(knockoutMatches.length, 'knockout match')} created` : 'Seed every approved team into the bracket',
      action: bracketDone
        ? `<button type="button" class="btn btn-ghost btn-xs" data-action="host-tab" data-tab="bracket">View</button>`
        : `<button type="button" class="btn btn-ghost btn-xs" data-action="generate-knockout">Generate</button>`
    });
  }

  checklist.push({
    done: allScheduled,
    title: 'Set every kickoff',
    sub: view.matches.length
      ? `${playableMatches.filter((match) => match.kickoff).length}/${playableMatches.length} matches scheduled`
      : isGroups ? 'Generate fixtures first' : 'Generate the bracket first',
    action: playableMatches.length ? `<button type="button" class="btn btn-ghost btn-xs" data-action="auto-schedule">Auto-schedule</button>` : ''
  });

  if (isGroups) {
    checklist.push({
      done: bracketDone,
      title: 'Build the knockout bracket',
      sub: bracketDone ? `${pluralize(knockoutMatches.length, 'knockout match')} created` : 'Seeds pull from the group standings',
      action: `<button type="button" class="btn btn-ghost btn-xs" data-action="host-tab" data-tab="bracket">${bracketDone ? 'View' : 'Build'}</button>`
    });
  }

  checklist.push({
    done: finalDone,
    title: 'Crown a champion',
    sub: finalDone ? 'The final has a winner' : 'Finish the final to complete the story',
    action: `<button type="button" class="btn btn-ghost btn-xs" data-action="host-tab" data-tab="bracket">Bracket</button>`
  });

  const nextPanel = upcoming.length
    ? `<div class="match-list">${upcoming.map((match) => matchCardHTML(match, { host: true })).join('')}</div>`
    : emptyState({
      iconName: 'calendar',
      title: 'No matches scheduled yet',
      message: view.matches.length
        ? 'Set kickoff times for your fixtures to see them here.'
        : isGroups
          ? 'Draw groups and generate fixtures to create your matches.'
          : 'Generate the bracket to create your knockout matches.',
      action: view.matches.length
        ? `<button type="button" class="btn btn-primary btn-sm" data-action="auto-schedule">${icon('clock')} Auto-schedule</button>`
        : isGroups
          ? (groupsDrawn ? `<button type="button" class="btn btn-primary btn-sm" data-action="generate-fixtures">${icon('calendar')} Generate fixtures</button>` : `<button type="button" class="btn btn-primary btn-sm" data-action="draw-groups">${icon('grid')} Draw groups</button>`)
          : (approved.length >= 2 ? `<button type="button" class="btn btn-primary btn-sm" data-action="generate-knockout">${icon('bracket')} Generate bracket</button>` : '')
    });

  return `
    <div class="stats">
      <div class="stat accent">
        <div class="stat-label">${icon('users')} Teams</div>
        <div class="stat-value">${approved.length} <small>approved</small></div>
      </div>
      <div class="stat">
        <div class="stat-label">${icon('user')} Waiting</div>
        <div class="stat-value">${pending.length} <small>to review</small></div>
      </div>
      <div class="stat">
        <div class="stat-label">${icon('calendar')} Matches</div>
        <div class="stat-value">${finished.length}<small>/ ${view.matches.length} played</small></div>
      </div>
      <div class="stat">
        <div class="stat-label">${icon('pin')} Venues</div>
        <div class="stat-value">${view.venues.length} <small>ready</small></div>
      </div>
    </div>

    <div class="overview-grid" style="margin-top:18px">
      <div class="stack" style="gap:18px">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Tournament setup</h2>
              <p>Work down the list and your tournament runs itself.</p>
            </div>
            <span class="badge group">${checklist.filter((item) => item.done).length}/${checklist.length} done</span>
          </div>
          <div class="checklist">${checklist.map(checkItemHTML).join('')}</div>
        </section>

        ${pending.length ? `<section class="panel">
          <div class="panel-head">
            <div>
              <h2>Waiting for your approval</h2>
              <p>${pluralize(pending.length, 'captain')} submitted a team.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-action="host-tab" data-tab="teams">View all</button>
          </div>
          <div class="pending-grid">
            ${pending.slice(0, 3).map((team) => `<div class="pending-card">
              <div class="row gap-10">
                ${avatarHTML(team.name)}
                <div style="min-width:0">
                  <h3 style="font-size:.92rem">${esc(team.name)}</h3>
                  <p class="small muted">${esc(team.captainName || 'Captain not given')} · ${pluralize(team.players.length, 'player')}</p>
                </div>
              </div>
              <div class="actions">
                <button type="button" class="btn btn-primary btn-sm" data-action="approve-team" data-id="${team.id}">${icon('check')} Approve</button>
                <button type="button" class="btn btn-ghost btn-sm" data-action="manage-team" data-id="${team.id}">Review</button>
              </div>
            </div>`).join('')}
          </div>
        </section>` : ''}

        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Next up</h2>
              <p>The next fixtures on the calendar.</p>
            </div>
            <button type="button" class="btn btn-ghost btn-sm" data-action="host-tab" data-tab="matches">All matches</button>
          </div>
          ${nextPanel}
        </section>
      </div>

      <div class="stack" style="gap:18px">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Your codes</h2>
              <p>Share the public code, keep the host code private.</p>
            </div>
          </div>
          <div class="code-list">
            <div class="code-row">
              <div>
                <div class="code-label">Host code</div>
                <span class="code">${esc(tournament.hostCode)}</span>
              </div>
              <div class="code-actions">
                <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(tournament.hostCode)}" title="Copy host code" aria-label="Copy host code">${icon('copy')}</button>
              </div>
            </div>
            <div class="code-row">
              <div>
                <div class="code-label">Public code</div>
                <span class="code">${esc(tournament.publicCode)}</span>
              </div>
              <div class="code-actions">
                <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(tournament.publicCode)}" title="Copy public code" aria-label="Copy public code">${icon('copy')}</button>
                <a class="btn-icon" href="#/t/${encodeURIComponent(tournament.publicCode)}" target="_blank" rel="noopener" title="Open public page" aria-label="Open public page">${icon('external')}</a>
              </div>
            </div>
            <div class="code-row">
              <div>
                <div class="code-label">Captain invite link</div>
                <span class="small muted" style="display:block;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(location.origin)}/#/join/${esc(tournament.publicCode)}</span>
              </div>
              <div class="code-actions">
                <button type="button" class="btn-icon" data-action="copy-invite" title="Copy invite" aria-label="Copy invite">${icon('link')}</button>
              </div>
            </div>
          </div>
          <p class="form-note" style="margin-top:12px">Team codes live on the Teams tab. Each captain opens <strong>#/team</strong> and enters theirs.</p>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Quick actions</h2>
              <p>The things you will reach for most.</p>
            </div>
          </div>
          <div class="stack" style="gap:8px">
            <button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="add-team">${icon('plus')} Add a team manually</button>
            ${isGroups ? `<button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="draw-groups">${icon('grid')} Draw groups</button>` : ''}
            ${!isGroups && !bracketDone ? `<button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="generate-knockout">${icon('bracket')} Generate bracket</button>` : ''}
            <button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="auto-schedule" ${playableMatches.length ? '' : 'disabled'}>${icon('clock')} Auto-schedule matches</button>
            <button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="host-tab" data-tab="bracket">${icon('bracket')} Open the bracket</button>
            <button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="export">${icon('download')} Download a backup</button>
          </div>
        </section>
      </div>
    </div>`;
}
