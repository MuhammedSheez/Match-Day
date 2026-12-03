'use strict';

/* ==========================================================================
   Team (captain) views
   ========================================================================== */

async function renderTeam() {
  if (!state.teamCode) {
    renderTeamLogin();
    return;
  }
  if (!state.team) {
    app.innerHTML = bootScreen('Finding your team…');
    const ok = await loadTeam({ silent: true });
    if (!ok) {
      renderTeamLogin('That team code was not found. Ask your host for the correct code.');
      return;
    }
  }
  renderTeamDashboard();
}

function renderTeamLogin(message = '') {
  app.innerHTML = `<div class="auth-wrap">
    <div class="auth-card">
      ${brandHTML()}
      <span class="kicker">Team access</span>
      <h1 style="margin-top:12px">Open your team page</h1>
      <p>Enter the team code your host gave you. It looks like <span class="mono accent">FALCONS-4K7Q</span>.</p>
      ${message ? `<div class="warning-box" style="margin-bottom:16px">${icon('alert')}<span>${esc(message)}</span></div>` : ''}
      <form data-form="team-lookup">
        <div class="field">
          <label for="team-code">Team code</label>
          <input id="team-code" name="code" required maxlength="30" placeholder="FALCONS-4K7Q" autocomplete="off" autocapitalize="characters" autofocus>
        </div>
        <button class="btn btn-primary btn-block" type="submit">${icon('arrow')} Open team page</button>
      </form>
      <div class="fineprint">
        No code yet? <a class="link" href="#/join">Register your team</a><br>
        Want a look around? <button type="button" class="link" data-action="demo-team" style="border:0;background:none;padding:0;font:inherit">Open the demo team</button>
      </div>
      ${authCreditHTML()}
    </div>
  </div>`;
}

function teamStatusNotice(team, tournament) {
  if (team.status === 'pending') {
    return `<div class="warning-box" style="margin-bottom:16px">
      ${icon('clock')}<span><strong>Your entry is waiting for approval.</strong> You can still edit your squad below. Your fixtures appear once the host approves ${esc(team.name)}.</span>
    </div>`;
  }
  if (team.status === 'rejected') {
    return `<div class="danger-zone" style="margin-bottom:16px;padding:13px 15px;border:1px solid rgba(255,107,107,.25);border-radius:12px;font-size:.82rem;color:#ffb3b3">
      <strong>Your entry was not accepted.</strong> Contact ${tournament.name ? 'the host' : 'the host'} if you think this is a mistake.
    </div>`;
  }
  return '';
}

function teamUpcomingMatches(view) {
  const me = view.myTeam;
  return view.matches
    .filter((match) => (match.teamA && match.teamA.id === me.id) || (match.teamB && match.teamB.id === me.id))
    .sort((a, b) => {
      const at = a.kickoff ? new Date(a.kickoff).getTime() : Infinity;
      const bt = b.kickoff ? new Date(b.kickoff).getTime() : Infinity;
      return at - bt;
    });
}

function nextMatchPanelHTML(match, me, tournament) {
  if (!match) {
    return `<section class="next-match">
      <div class="nm-top">
        <span class="badge group">${icon('calendar')} Next match</span>
      </div>
      <div class="center" style="padding:20px 0 8px">
        <div class="empty-icon" style="margin:0 auto 12px;width:46px;height:46px;border-radius:13px;display:grid;place-items:center;background:rgba(255,255,255,.04);color:var(--muted-2)">${icon('calendar')}</div>
        <h2 style="font-size:1rem;margin-bottom:6px">No match scheduled yet</h2>
        <p class="small muted">Your fixtures will appear here when the host publishes the schedule.</p>
      </div>
    </section>`;
  }
  const isHome = match.teamA && match.teamA.id === me.id;
  const opponent = isHome ? match.teamB : match.teamA;
  const home = match.teamA ? match.teamA.name : 'To be decided';
  const away = match.teamB ? match.teamB.name : 'To be decided';
  const kickoff = match.kickoff;
  const canCalendar = Boolean(kickoff);
  return `<section class="next-match">
    <div class="nm-top">
      <span class="badge group">${icon('calendar')} ${match.status === 'live' ? 'Playing now' : 'Next match'}</span>
      <div class="row gap-8 wrap">
        <span class="badge">${esc(stageText(match))}</span>
        ${kickoff ? `<span class="countdown">${icon('clock')} <span data-countdown="${esc(kickoff)}">${esc(countdownText(kickoff))}</span></span>` : ''}
      </div>
    </div>
    <div class="nm-teams">
      <div class="nm-team">
        ${avatarHTML(home)}
        <strong>${esc(home)}</strong>
        <span class="tiny muted-2">${isHome ? 'You' : 'Home'}</span>
      </div>
      <span class="nm-vs">${match.status === 'live' || match.status === 'finished' ? 'LIVE' : 'VS'}</span>
      <div class="nm-team">
        ${avatarHTML(away)}
        <strong>${esc(away)}</strong>
        <span class="tiny muted-2">${opponent && opponent.id === me.id ? 'You' : 'Away'}</span>
      </div>
    </div>
    <div class="nm-meta">
      <div>${icon('calendar')}<span>${esc(fmtDateLong(kickoff))}</span></div>
      <div>${icon('clock')}<span>${esc(fmtTime(kickoff))}</span></div>
      <div>${icon('pin')}<span>${esc(match.venue ? `${match.venue.name}${match.venue.address ? ' · ' + match.venue.address : ''}` : 'Venue TBC')}</span></div>
    </div>
    ${canCalendar ? `<div class="row center" style="justify-content:center;margin-top:16px">
      <button type="button" class="btn btn-outline btn-sm" data-action="add-calendar" data-id="${match.id}">${icon('calendar')} Add to calendar</button>
    </div>` : ''}
  </section>`;
}

function teamFixtureRowsHTML(matches, me) {
  if (!matches.length) {
    return `<p class="small muted" style="padding:8px 2px">No fixtures to show yet.</p>`;
  }
  return `<div class="fixture-list">${matches.map((match) => {
    const home = match.teamA ? match.teamA.name : 'TBD';
    const away = match.teamB ? match.teamB.name : 'TBD';
    const score = match.scoreA !== null && match.scoreA !== undefined && match.scoreB !== null && match.scoreB !== undefined
      ? `${match.scoreA} - ${match.scoreB}`
      : 'vs';
    const hasScore = score !== 'vs';
    const isMe = (match.teamA && match.teamA.id === me.id) || (match.teamB && match.teamB.id === me.id);
    return `<div class="fixture-row" ${isMe ? 'style="border-color:rgba(201,247,94,.24)"' : ''}>
      <div class="fx-date"><strong>${esc(fmtDate(match.kickoff))}</strong>${esc(fmtTime(match.kickoff))}</div>
      <div class="fx-teams">${esc(home)} <span class="muted-2">vs</span> ${esc(away)}
        <div class="tiny muted-2" style="margin-top:2px">${esc(stageText(match))}${match.venue ? ' · ' + esc(match.venue.name) : ''}</div>
      </div>
      <div class="fx-score ${hasScore ? '' : 'muted'}">${esc(score)}</div>
    </div>`;
  }).join('')}</div>`;
}

function teamSquadPanelHTML(view) {
  const me = view.myTeam;
  const players = me.players || [];
  return `<section class="panel">
    <div class="panel-head">
      <div>
        <h2>Your squad</h2>
        <p>${players.length ? pluralize(players.length, 'player') + ' submitted to the host' : 'No players submitted yet'}</p>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="edit-squad">${icon('edit')} ${players.length ? 'Edit' : 'Add squad'}</button>
    </div>
    ${players.length ? `<div class="squad-list">
      ${players.map((player) => `<div class="squad-player">
        <span class="shirt">${player.number !== null && player.number !== undefined && player.number !== '' ? esc(player.number) : '–'}</span>
        <span>${esc(player.name)}</span>
        <span class="pos">${esc(player.position || '')}</span>
      </div>`).join('')}
    </div>` : `<div class="empty-state" style="border:0;padding:22px 10px">
      <p class="small muted">Add your players so the host can check your squad before matchday.</p>
      <button type="button" class="btn btn-primary btn-sm" data-action="edit-squad">${icon('plus')} Add players</button>
    </div>`}
  </section>`;
}

function teamGroupPanelHTML(view, me) {
  if (view.tournament.format === 'knockout') return '';
  const group = view.groups.find((entry) => entry.name === me.group);
  if (!group) {
    return `<section class="panel">
      <div class="panel-head"><div><h2>Group stage</h2><p>Your group has not been drawn yet.</p></div></div>
      <p class="small muted">The host will publish the groups after registration closes.</p>
    </section>`;
  }
  return `<section class="panel flush">
    <div class="group-card-head">
      <div>
        <h3>Group ${esc(group.name)}</h3>
        <span class="meta">Top ${view.tournament.qualifiersPerGroup} qualify</span>
      </div>
      <span class="badge group">${pluralize(group.teams.length, 'team')}</span>
    </div>
    ${standingsTable(group, { qualifyCount: view.tournament.qualifiersPerGroup, meId: me.id })}
  </section>`;
}

function renderTeamDashboard() {
  const view = state.team;
  if (!view) {
    renderTeamLogin();
    return;
  }
  const me = view.myTeam;
  const tournament = view.tournament;
  const ownMatches = teamUpcomingMatches(view);
  const next = view.nextMatch || null;
  const upcoming = ownMatches.filter((match) => match.status === 'scheduled' || match.status === 'live');
  const results = ownMatches.filter((match) => match.status === 'finished').slice().reverse();

  app.innerHTML = `
    <header class="site-header">
      <nav class="nav shell" aria-label="Primary">
        ${brandHTML()}
        <div class="nav-links">
          <a href="#team-overview" data-scroll="team-overview">Overview</a>
          <a href="#team-fixtures" data-scroll="team-fixtures">Fixtures</a>
          ${view.tournament.format === 'groups_knockout' ? '<a href="#team-group" data-scroll="team-group">Group</a>' : ''}
          <a href="#team-squad" data-scroll="team-squad">Squad</a>
        </div>
        ${navMenuHTML([
          '<a href="#team-overview" data-scroll="team-overview">Overview</a>',
          '<a href="#team-fixtures" data-scroll="team-fixtures">Fixtures</a>',
          view.tournament.format === 'groups_knockout' ? '<a href="#team-group" data-scroll="team-group">Group table</a>' : '',
          '<a href="#team-squad" data-scroll="team-squad">Squad</a>',
          `<a href="#/t/${encodeURIComponent(tournament.publicCode)}">Tournament page</a>`,
          '<button type="button" data-action="logout-team">Leave team view</button>'
        ].filter(Boolean))}
        <div class="nav-actions">
          <a class="btn btn-ghost btn-sm" href="#/t/${encodeURIComponent(tournament.publicCode)}">${icon('external')} Tournament</a>
          <button class="btn btn-ghost btn-sm" type="button" data-action="logout-team">${icon('logout')} Leave</button>
        </div>
      </nav>
    </header>

    <main class="shell" id="main" style="padding-top:26px;padding-bottom:60px">
      <div class="row gap-8 wrap" style="margin-bottom:14px">
        <a class="link small" href="#/">← Matchday home</a>
        <span class="muted-2">/</span>
        <span class="small muted">${esc(tournament.name)}</span>
      </div>

      <header class="team-header" id="team-overview">
        <div class="team-identity">
          ${avatarHTML(me.name)}
          <div style="min-width:0">
            <div class="row gap-8 wrap">
              <span class="badge ${me.status}">${esc(TEAM_STATUS_LABELS[me.status] || me.status)}</span>
              ${me.group ? `<span class="badge group">Group ${esc(me.group)}</span>` : ''}
            </div>
            <h1 style="margin-top:7px">${esc(me.name)}</h1>
            <div class="sub">
              <span>${me.captainName ? 'Captain: ' + esc(me.captainName) : 'Captain not set'}</span>
              <span>·</span>
              <span>${pluralize(me.players.length, 'player')}</span>
              <span>·</span>
              <span class="mono">${esc(me.code)}</span>
            </div>
          </div>
        </div>
        <div class="dash-actions">
          <button class="btn-icon" type="button" data-action="refresh-team" title="Refresh" aria-label="Refresh">${icon('refresh')}</button>
          <button class="btn btn-primary btn-sm" type="button" data-action="edit-squad">${icon('edit')} Edit squad</button>
        </div>
      </header>

      ${teamStatusNotice(me, tournament)}

      <div class="team-layout">
        <div class="stack" style="gap:18px">
          ${nextMatchPanelHTML(next, me, tournament)}

          <section class="panel" id="team-fixtures">
            <div class="panel-head">
              <div>
                <h2>Your schedule</h2>
                <p>Every match for ${esc(me.name)}, with times and pitches.</p>
              </div>
              <span class="badge">${pluralize(ownMatches.length, 'match')}</span>
            </div>
            ${teamFixtureRowsHTML(ownMatches, me)}
          </section>

          ${results.length ? `<section class="panel">
            <div class="panel-head"><div><h2>Results</h2><p>Your completed matches.</p></div></div>
            ${teamFixtureRowsHTML(results, me)}
          </section>` : ''}

          ${view.bracket ? `<section class="panel" style="padding-bottom:10px">
            <div class="panel-head">
              <div><h2>Knockout bracket</h2><p>Follow the road to the final.</p></div>
              <span class="badge group">${pluralize(view.bracket.rounds.length, 'round')}</span>
            </div>
            ${championBannerHTML(view.bracket, view.teams)}
            ${bracketHTML(view.bracket)}
          </section>` : ''}
        </div>

        <div class="stack" style="gap:18px">
          <section class="panel">
            <div class="panel-head"><div><h2>Your next fixture</h2><p>Quick details to save.</p></div></div>
            ${next && (next.status === 'scheduled' || next.status === 'live') ? `<div class="stack" style="gap:11px">
              <div class="row gap-10">
                ${icon('calendar', 'accent')}
                <div><div class="tiny muted-2">DATE</div><strong style="font-size:.86rem">${esc(fmtDateLong(next.kickoff))}</strong></div>
              </div>
              <div class="row gap-10">
                ${icon('clock', 'accent')}
                <div><div class="tiny muted-2">KICKOFF</div><strong style="font-size:.86rem">${esc(fmtTime(next.kickoff))}</strong></div>
              </div>
              <div class="row gap-10">
                ${icon('pin', 'accent')}
                <div><div class="tiny muted-2">VENUE</div><strong style="font-size:.86rem">${esc(next.venue ? next.venue.name : 'Venue TBC')}</strong>${next.venue && next.venue.address ? `<div class="tiny muted-2">${esc(next.venue.address)}</div>` : ''}</div>
              </div>
              <div style="padding-top:4px" class="tiny muted-2">${esc(stageText(next))}${next.kickoff ? ' · ' + esc(countdownText(next.kickoff)) : ''}</div>
            </div>` : `<p class="small muted">No upcoming fixture details yet.</p>`}
          </section>

          ${tournament.format === 'groups_knockout' ? `<div id="team-group">${teamGroupPanelHTML(view, me)}</div>` : ''}

          <section class="panel" id="team-squad">
            <div class="panel-head">
              <div><h2>Team</h2><p>Your registration details.</p></div>
            </div>
            <div class="stack" style="gap:9px">
              <div class="row spread gap-10"><span class="small muted">Team code</span><span class="code">${esc(me.code)}</span></div>
              <div class="row spread gap-10"><span class="small muted">Captain</span><span class="small bold">${esc(me.captainName || 'Not set')}</span></div>
              <div class="row spread gap-10"><span class="small muted">Players</span><span class="small bold">${me.players.length}</span></div>
              <div class="row spread gap-10"><span class="small muted">Tournament code</span><span class="mono small accent">${esc(tournament.publicCode)}</span></div>
            </div>
            <p class="form-note" style="margin-top:12px">Only your host can change your approval status${tournament.format === 'groups_knockout' ? ' or group' : ''}.</p>
          </section>

          ${teamSquadPanelHTML(view)}
        </div>
      </div>
    </main>

    ${footerHTML(`${tournament.name} · Team view`)}`;
}

function refreshCountdowns() {
  document.querySelectorAll('[data-countdown]').forEach((node) => {
    const text = countdownText(node.dataset.countdown);
    if (node.textContent !== text) node.textContent = text;
  });
}
