'use strict';

/* ==========================================================================
   Host: teams, groups, matches, bracket, settings
   ========================================================================== */

function teamCardHTML(team, view) {
  const groupBadge = view.tournament.format !== 'groups_knockout'
    ? ''
    : team.group
      ? `<span class="badge group">Group ${esc(team.group)}</span>`
      : `<span class="badge">Unassigned</span>`;
  return `<article class="team-card" data-team-name="${esc(team.name.toLowerCase())}">
    <div class="team-card-head">
      ${avatarHTML(team.name)}
      <div class="name">
        <h3>${esc(team.name)}</h3>
        <div class="captain">${team.captainName ? 'Capt. ' + esc(team.captainName) : 'No captain name'}</div>
      </div>
    </div>
    <div class="row gap-6 wrap">
      ${groupBadge}
      <span class="badge ${team.status}">${esc(TEAM_STATUS_LABELS[team.status] || team.status)}</span>
      <span class="badge">${pluralize(team.players.length, 'player')}</span>
    </div>
    <div class="row spread code-row">
      <span class="code">${esc(team.code)}</span>
      <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(team.code)}" title="Copy team code" aria-label="Copy ${esc(team.name)} team code">${icon('copy')}</button>
    </div>
    <div class="team-card-actions">
      <button type="button" class="btn btn-ghost btn-sm" data-action="manage-team" data-id="${team.id}">${icon('edit')} Manage</button>
      <div class="spacer"></div>
      ${team.status === 'pending' ? `<button type="button" class="btn btn-primary btn-sm" data-action="approve-team" data-id="${team.id}">Approve</button>` : ''}
    </div>
  </article>`;
}

function pendingCardHTML(team) {
  return `<article class="pending-card" data-team-name="${esc(team.name.toLowerCase())}">
    <div class="row gap-10">
      ${avatarHTML(team.name)}
      <div style="min-width:0">
        <h3 style="font-size:.95rem">${esc(team.name)}</h3>
        <p class="small muted">${team.captainName ? 'Capt. ' + esc(team.captainName) : 'Captain not given'}${team.captainPhone ? ' · ' + esc(team.captainPhone) : ''}</p>
      </div>
    </div>
    <p class="squad-preview">${team.players.length ? pluralize(team.players.length, 'player') + ' submitted' : 'No squad submitted yet'}</p>
    <div class="actions">
      <button type="button" class="btn btn-primary btn-sm" data-action="approve-team" data-id="${team.id}">${icon('check')} Approve</button>
      <button type="button" class="btn btn-ghost btn-sm" data-action="manage-team" data-id="${team.id}">Review</button>
      <button type="button" class="btn btn-danger btn-sm" data-action="reject-team" data-id="${team.id}">Reject</button>
    </div>
  </article>`;
}

function hostTeamsTab(view) {
  const pending = view.teams.filter((team) => team.status === 'pending');
  const approved = view.teams.filter((team) => team.status === 'approved');
  const rejected = view.teams.filter((team) => team.status === 'rejected');

  return `
    <div class="toolbar">
      <input class="search" type="search" placeholder="Search teams…" data-team-search aria-label="Search teams">
      <button type="button" class="btn btn-ghost btn-sm" data-action="copy-invite">${icon('link')} Invite captains</button>
      <div class="spacer"></div>
      <button type="button" class="btn btn-primary btn-sm" data-action="add-team">${icon('plus')} Add team</button>
    </div>

    ${pending.length ? `<section>
      <div class="section-title">
        <h2>Waiting for approval</h2>
        <span class="hint">${pluralize(pending.length, 'team')} pending</span>
      </div>
      <div class="pending-grid">${pending.map(pendingCardHTML).join('')}</div>
    </section>` : ''}

    <section>
      <div class="section-title">
        <h2>Approved teams</h2>
        <span class="hint">${approved.length} ready to play</span>
      </div>
      ${approved.length
        ? `<div class="team-grid">${approved.map((team) => teamCardHTML(team, view)).join('')}</div>`
        : emptyState({
          iconName: 'users',
          title: 'No approved teams yet',
          message: 'Approve the teams that submitted a code, or add one manually if a captain is not using the site.',
          action: `<button type="button" class="btn btn-primary btn-sm" data-action="add-team">${icon('plus')} Add a team</button>`
        })}
    </section>

    ${rejected.length ? `<section>
      <div class="section-title">
        <h2>Not accepted</h2>
        <span class="hint">${rejected.length} rejected</span>
      </div>
      <div class="team-grid">${rejected.map((team) => teamCardHTML(team, view)).join('')}</div>
    </section>` : ''}`;
}

function hostGroupsTab(view) {
  if (view.tournament.format !== 'groups_knockout') {
    return emptyState({
      iconName: 'bracket',
      title: 'This is a knockout-only tournament',
      message: 'There are no groups to draw. Head to the Bracket tab and generate the knockout from your approved teams.',
      action: `<button type="button" class="btn btn-primary btn-sm" data-action="host-tab" data-tab="bracket">Open bracket</button>`
    });
  }

  const approved = view.teams.filter((team) => team.status === 'approved');
  const groupMatches = view.matches.filter((match) => match.stage === 'group');
  const groupsWithTeams = view.groups.filter((group) => group.teams.length > 0);
  const groupsParameter = `<select name="groupCount" data-change="group-count" aria-label="Number of groups">
    ${[1, 2, 3, 4, 5, 6, 7, 8].map((count) => `<option value="${count}" ${count === view.tournament.groupCount ? 'selected' : ''}>${count} ${count === 1 ? 'group' : 'groups'}</option>`).join('')}
  </select>`;

  return `
    <section class="panel">
      <div class="panel-head">
        <div>
          <h2>Group draw</h2>
          <p>Shuffle approved teams into groups. You can move any team by hand afterwards.</p>
        </div>
        <span class="badge group">${approved.length} approved</span>
      </div>
      <div class="draw-controls">
        <div class="field">
          <label>Groups</label>
          ${groupsParameter}
        </div>
        <div class="field">
          <label>Qualify per group</label>
          <select name="qualifiers" data-qualifiers-select aria-label="Qualifiers per group">
            ${[1, 2, 3, 4].map((count) => `<option value="${count}" ${count === view.tournament.qualifiersPerGroup ? 'selected' : ''}>${count} ${count === 1 ? 'team' : 'teams'}</option>`).join('')}
          </select>
        </div>
        <button type="button" class="btn btn-primary" data-action="draw-groups">${icon('grid')} ${groupsWithTeams.length ? 'Redraw groups' : 'Draw groups'}</button>
        <button type="button" class="btn btn-ghost" data-action="generate-fixtures" ${groupsWithTeams.length ? '' : 'disabled'}>${icon('calendar')} Generate fixtures</button>
      </div>
      <p class="form-note" style="margin-top:12px" data-group-preview>${view.tournament.groupCount} ${view.tournament.groupCount === 1 ? 'group' : 'groups'} · top ${view.tournament.qualifiersPerGroup} qualify · ${view.tournament.groupCount * view.tournament.qualifiersPerGroup} knockout places${groupMatches.length ? ' · applied when you redraw' : ''}</p>
      <p class="form-note" style="margin-top:6px">${groupMatches.length ? `${pluralize(groupMatches.length, 'group match')} exist. Redrawing or regenerating replaces them, including any scores.` : 'Fixtures create a full round-robin inside every group.'}</p>
    </section>

    <div class="section-title">
      <h2>Standings</h2>
      <span class="hint">Top ${view.tournament.qualifiersPerGroup} per group qualify</span>
    </div>

    ${groupsWithTeams.length ? `<div class="group-grid">
      ${view.groups.map((group) => {
        const groupTeams = view.teams.filter((team) => team.group === group.name);
        return `<section class="group-card">
          <div class="group-card-head">
            <h3>Group ${esc(group.name)}</h3>
            <span class="meta">${pluralize(groupTeams.length, 'team')}</span>
          </div>
          ${standingsTable(group, { qualifyCount: view.tournament.qualifiersPerGroup })}
          <div class="group-teams">
            ${groupTeams.length ? groupTeams.map((team) => `<div class="group-team-row">
              <span class="avatar sm">${esc(initials(team.name))}</span>
              <span class="grow">${esc(team.name)}</span>
              <select data-change="team-group" data-team-id="${team.id}" aria-label="Move ${esc(team.name)} to another group">
                ${groupOptionsHTML(view.groups, group.name)}
              </select>
            </div>`).join('') : '<p class="small muted">No teams in this group yet.</p>'}
          </div>
        </section>`;
      }).join('')}
    </div>` : emptyState({
      iconName: 'grid',
      title: 'No groups drawn yet',
      message: approved.length >= 2
        ? 'Choose how many groups you want and draw the teams.'
        : 'Approve at least two teams before drawing groups.',
      action: approved.length >= 2
        ? `<button type="button" class="btn btn-primary btn-sm" data-action="draw-groups">Draw groups</button>`
        : `<button type="button" class="btn btn-primary btn-sm" data-action="host-tab" data-tab="teams">Review teams</button>`
    })}`;
}

function matchFilterChips() {
  const filters = [
    ['all', 'All'],
    ['upcoming', 'Upcoming'],
    ['live', 'Live'],
    ['finished', 'Finished'],
    ['knockout', 'Knockout']
  ];
  return `<div class="filter-chips">${filters.map(([value, label]) =>
    `<button type="button" class="chip ${state.matchFilter === value ? 'active' : ''}" data-action="match-filter" data-filter="${value}">${label}</button>`
  ).join('')}</div>`;
}

function filterMatches(matches) {
  const playable = matches.filter((match) => match.status !== 'bye');
  switch (state.matchFilter) {
    case 'upcoming': return playable.filter((match) => match.status === 'scheduled' || match.status === 'live');
    case 'live': return playable.filter((match) => match.status === 'live');
    case 'finished': return playable.filter((match) => match.status === 'finished');
    case 'knockout': return playable.filter((match) => match.stage !== 'group');
    default: return playable;
  }
}

function groupedMatchesHTML(matches, empty = {}) {
  if (!matches.length) {
    return emptyState({
      iconName: 'calendar',
      title: empty.title || 'No matches in this view',
      message: empty.message || 'Change the filter, generate fixtures, or add a match.',
      action: empty.action || `<button type="button" class="btn btn-primary btn-sm" data-action="add-match">${icon('plus')} Add match</button>`
    });
  }
  const sorted = matches.slice().sort((a, b) => {
    const at = a.kickoff ? new Date(a.kickoff).getTime() : Infinity;
    const bt = b.kickoff ? new Date(b.kickoff).getTime() : Infinity;
    if (state.matchFilter === 'finished') return bt - at;
    return at - bt;
  });
  const groups = new Map();
  for (const match of sorted) {
    const key = match.kickoff ? dateKey(match.kickoff) : 'tbc';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(match);
  }
  return Array.from(groups.entries()).map(([key, groupMatches]) => {
    const sample = groupMatches.find((match) => match.kickoff);
    return `<div class="match-date-head">${esc(sample ? dateHeading(sample.kickoff) : 'Kickoff time to be confirmed')}</div>
      <div class="match-list">${groupMatches.map((match) => matchCardHTML(match, { host: true })).join('')}</div>`;
  }).join('');
}

function hostMatchesTab(view) {
  const filtered = filterMatches(view.matches);
  const isGroups = view.tournament.format === 'groups_knockout';
  const groupsDrawn = view.groups.some((group) => group.teams.length >= 2);
  const approvedCount = view.teams.filter((team) => team.status === 'approved').length;
  const knockoutCount = view.matches.filter((match) => match.stage !== 'group' && match.status !== 'bye').length;
  const playableCount = view.matches.filter((match) => match.status !== 'bye').length;
  const noMatches = playableCount === 0;

  let emptyStateOptions = {};
  let infoBox = '';
  if (noMatches) {
    if (isGroups) {
      if (!groupsDrawn) {
        infoBox = `<div class="info-box" style="margin-bottom:14px">
          ${icon('grid')}<span>Draw your groups first. Split the approved teams into groups, then generate the round-robin fixtures here.</span>
        </div>`;
        emptyStateOptions = {
          title: 'Draw groups to get started',
          message: approvedCount >= 2
            ? 'Split your approved teams into groups. Fixtures are generated automatically after that.'
            : 'Approve at least two teams before drawing groups.',
          action: approvedCount >= 2
            ? `<button type="button" class="btn btn-primary btn-sm" data-action="draw-groups">${icon('grid')} Draw groups</button>`
            : `<button type="button" class="btn btn-primary btn-sm" data-action="host-tab" data-tab="teams">${icon('users')} Review teams</button>`
        };
      } else {
        infoBox = `<div class="info-box" style="margin-bottom:14px">
          ${icon('calendar')}<span>Groups are drawn. Generate the fixtures so every team plays the others in its group.</span>
        </div>`;
        emptyStateOptions = {
          title: 'Generate your group fixtures',
          message: 'Every team plays the other teams in its group. You can then set kickoff times and venues.',
          action: `<button type="button" class="btn btn-primary btn-sm" data-action="generate-fixtures">${icon('calendar')} Generate fixtures</button>`
        };
      }
    } else if (!knockoutCount) {
      infoBox = `<div class="info-box" style="margin-bottom:14px">
        ${icon('bracket')}<span>This is a knockout-only tournament. Approve at least two teams, then generate the bracket — its matches will appear here automatically.</span>
      </div>`;
      emptyStateOptions = {
        title: 'Generate the knockout bracket',
        message: approvedCount >= 2
          ? 'Every approved team is seeded into a single-elimination bracket.'
          : 'Approve at least two teams before generating the bracket.',
        action: approvedCount >= 2
          ? `<button type="button" class="btn btn-primary btn-sm" data-action="generate-knockout">${icon('bracket')} Generate bracket</button>`
          : `<button type="button" class="btn btn-primary btn-sm" data-action="host-tab" data-tab="teams">${icon('users')} Review teams</button>`
      };
    }
  }

  const addMatchOrGenerate = !isGroups
    ? (view.bracket
      ? `<button type="button" class="btn btn-primary btn-sm" data-action="host-tab" data-tab="bracket">${icon('bracket')} Open bracket</button>`
      : `<button type="button" class="btn btn-primary btn-sm" data-action="generate-knockout" ${approvedCount >= 2 ? '' : 'disabled'}>${icon('bracket')} Generate bracket</button>`)
    : noMatches
      ? `<button type="button" class="btn btn-primary btn-sm" data-action="${groupsDrawn ? 'generate-fixtures' : 'draw-groups'}" ${approvedCount >= 2 ? '' : 'disabled'}>${groupsDrawn ? `${icon('calendar')} Generate fixtures` : `${icon('grid')} Draw groups`}</button>`
      : `<button type="button" class="btn btn-primary btn-sm" data-action="add-match">${icon('plus')} Add match</button>`;

  return `
    <div class="toolbar">
      ${matchFilterChips()}
      <div class="spacer"></div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="auto-schedule" ${playableCount ? '' : 'disabled'}>${icon('clock')} Auto-schedule</button>
      ${addMatchOrGenerate}
    </div>

    ${infoBox}

    ${groupedMatchesHTML(filtered, emptyStateOptions)}`;
}

function hostBracketTab(view) {
  const unfinishedGroupMatches = view.matches.filter((match) => match.stage === 'group' && match.status !== 'finished' && match.status !== 'bye').length;
  const qualifiers = view.qualifiers || [];

  if (!view.bracket) {
    return `<section class="panel">
      <div class="panel-head">
        <div>
          <h2>${view.tournament.format === 'knockout' ? 'Knockout bracket' : 'Knockout stage'}</h2>
          <p>${view.tournament.format === 'knockout'
            ? 'Seed every approved team into a single-elimination bracket.'
            : `The top ${view.tournament.qualifiersPerGroup} from each group feed into the bracket.`}</p>
        </div>
        <span class="badge group">${qualifiers.length} qualified</span>
      </div>

      ${unfinishedGroupMatches ? `<div class="warning-box" style="margin-bottom:16px">
        ${icon('alert')}<span>${pluralize(unfinishedGroupMatches, 'group match')} still unplayed. The current group standings will be used to seed the bracket.</span>
      </div>` : ''}

      ${qualifiers.length >= 2 ? `<div class="table-wrap" style="border:1px solid var(--line);border-radius:12px;margin-bottom:16px">
        <table>
          <thead><tr><th>Seed</th><th>Team</th><th>From</th></tr></thead>
          <tbody>${qualifiers.map((entry, index) => `<tr>
            <td class="pos">${index + 1}</td>
            <td class="team-cell">${esc(entry.name)}</td>
            <td class="num" style="text-align:left;color:var(--muted)">${entry.group ? `Group ${esc(entry.group)} · ${entry.position}${entry.position === 1 ? 'st' : entry.position === 2 ? 'nd' : entry.position === 3 ? 'rd' : 'th'}` : 'Approved team'}</td>
          </tr>`).join('')}</tbody>
        </table>
      </div>` : `<div class="warning-box" style="margin-bottom:16px">
        ${icon('alert')}<span>${view.tournament.format === 'knockout' ? 'Approve at least two teams to generate a bracket.' : 'Draw groups and approve at least two teams to generate a bracket.'}</span>
      </div>`}

      <button type="button" class="btn btn-primary" data-action="generate-knockout" ${qualifiers.length >= 2 ? '' : 'disabled'}>
        ${icon('bracket')} Generate knockout bracket
      </button>
      <p class="form-note" style="margin-top:10px">If the team count is not a power of two, byes are added so every round stays balanced.</p>
    </section>`;
  }

  return `
    ${championBannerHTML(view.bracket, view.teams)}
    <div class="toolbar">
      <div class="row gap-8 wrap">
        <span class="badge group">${pluralize(view.bracket.rounds.length, 'round')}</span>
        <span class="badge">${pluralize(view.matches.filter((match) => match.stage !== 'group').length, 'match')}</span>
      </div>
      <div class="spacer"></div>
      <button type="button" class="btn btn-ghost btn-sm" data-action="generate-knockout">${icon('refresh')} Regenerate</button>
      <button type="button" class="btn btn-danger btn-sm" data-action="reset-bracket">${icon('trash')} Reset bracket</button>
    </div>
    <section class="panel" style="padding:16px 18px 6px">
      ${bracketHTML(view.bracket, { clickable: true })}
    </section>
    <div class="info-box" style="margin-top:14px">
      ${icon('check')}<span>Click any bracket match to set the score. The winner moves on automatically; if a match is tied, add the penalty shootout score.</span>
    </div>`;
}

function hostSettingsTab(view) {
  const tournament = view.tournament;
  const isGroups = tournament.format === 'groups_knockout';
  const hasMatches = view.matches.length > 0;
  const hasGroupMatches = view.matches.some((match) => match.stage === 'group');
  return `
    <div class="settings-grid">
      <div class="stack" style="gap:18px">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Tournament settings</h2>
              <p>These details power the public page and every team view.</p>
            </div>
          </div>
          <form data-form="settings">
            <div class="form-grid">
              <div class="field span-2">
                <label for="settings-name">Tournament name</label>
                <input id="settings-name" name="name" required maxlength="80" value="${esc(tournament.name)}">
              </div>
              <div class="field">
                <label for="settings-status">Status</label>
                <select id="settings-status" name="status">
                  ${['draft', 'registration', 'group_stage', 'knockout', 'completed'].map((status) =>
                    `<option value="${status}" ${tournament.status === status ? 'selected' : ''}>${esc(TOURNAMENT_STATUS_LABELS[status])}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="field">
                <label for="settings-format">Format</label>
                <select id="settings-format" name="format" ${hasMatches ? 'disabled aria-describedby="format-lock-note"' : ''}>
                  <option value="groups_knockout" ${tournament.format === 'groups_knockout' ? 'selected' : ''}>Groups + knockout</option>
                  <option value="knockout" ${tournament.format === 'knockout' ? 'selected' : ''}>Knockout only</option>
                </select>
                ${hasMatches ? '<span class="field-hint" id="format-lock-note">Format is locked once matches exist.</span>' : ''}
              </div>
              <div class="field ${isGroups ? '' : 'hidden'}" data-groups-setting>
                <label for="settings-groups">Number of groups</label>
                <select id="settings-groups" name="groupCount" ${hasGroupMatches ? 'disabled aria-describedby="groups-lock-note"' : ''}>
                  ${[1, 2, 3, 4, 5, 6, 7, 8].map((count) => `<option value="${count}" ${tournament.groupCount === count ? 'selected' : ''}>${count}</option>`).join('')}
                </select>
                ${hasGroupMatches
                  ? '<span class="field-hint" id="groups-lock-note">Group fixtures exist. Redraw groups from the Groups tab to change this.</span>'
                  : '<span class="field-hint">Used when you draw groups.</span>'}
              </div>
              <div class="field ${isGroups ? '' : 'hidden'}" data-groups-setting>
                <label for="settings-qualifiers">Qualifiers per group</label>
                <select id="settings-qualifiers" name="qualifiersPerGroup">
                  ${[1, 2, 3, 4].map((count) => `<option value="${count}" ${tournament.qualifiersPerGroup === count ? 'selected' : ''}>${count}</option>`).join('')}
                </select>
              </div>
              <div class="field ${isGroups ? '' : 'hidden'}" data-groups-setting>
                <label for="settings-win">Points for a win</label>
                <input id="settings-win" name="pointsWin" type="number" min="0" max="20" value="${tournament.points.win}">
              </div>
              <div class="field ${isGroups ? '' : 'hidden'}" data-groups-setting>
                <label for="settings-draw">Points for a draw</label>
                <input id="settings-draw" name="pointsDraw" type="number" min="0" max="20" value="${tournament.points.draw}">
              </div>
              <div class="field ${isGroups ? '' : 'hidden'}" data-groups-setting>
                <label for="settings-loss">Points for a loss</label>
                <input id="settings-loss" name="pointsLoss" type="number" min="0" max="20" value="${tournament.points.loss}">
              </div>
              <div class="field ${isGroups ? '' : 'hidden'}" data-groups-setting>
                <label for="settings-tiebreak">Tiebreaker order</label>
                <select id="settings-tiebreak" name="tiebreakOrder">
                  <option value="goal_diff,goals_for,name" ${tournament.tiebreakOrder === 'goal_diff,goals_for,name' || !tournament.tiebreakOrder ? 'selected' : ''}>Goal difference, then goals scored</option>
                  <option value="goals_for,goal_diff,name" ${tournament.tiebreakOrder === 'goals_for,goal_diff,name' ? 'selected' : ''}>Goals scored, then goal difference</option>
                  <option value="wins,goal_diff,goals_for,name" ${tournament.tiebreakOrder === 'wins,goal_diff,goals_for,name' ? 'selected' : ''}>Most wins, then goal difference</option>
                </select>
                <span class="field-hint">Points always decide first; this orders teams level on points.</span>
              </div>
              <div class="field">
                <label for="settings-match-minutes">Match length (minutes)</label>
                <input id="settings-match-minutes" name="matchMinutes" type="number" min="10" max="180" value="${tournament.matchMinutes}">
              </div>
              <div class="field">
                <label for="settings-rest-minutes">Minimum rest (minutes)</label>
                <input id="settings-rest-minutes" name="restMinutes" type="number" min="0" max="180" value="${tournament.restMinutes}">
                <span class="field-hint">Used to block overlapping kickoff times.</span>
              </div>
            </div>
            <div class="row gap-10 wrap" style="margin-top:16px">
              <button class="btn btn-primary" type="submit">${icon('check')} Save settings</button>
              <span class="form-note">${hasMatches ? 'The format is locked while matches exist. Reset the bracket and fixtures first to change it.' : 'Changing the format does not delete matches.'}</span>
            </div>
          </form>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div>
              <h2>Venues</h2>
              <p>Add the pitches and grounds used by this tournament.</p>
            </div>
            <span class="badge">${pluralize(view.venues.length, 'venue')}</span>
          </div>
          <form data-form="add-venue" class="inline-form" style="margin-bottom:14px">
            <input name="name" required maxlength="60" placeholder="Venue name" aria-label="Venue name" style="flex:1">
            <input name="address" maxlength="160" placeholder="Address (optional)" aria-label="Venue address" style="flex:1.2">
            <button class="btn btn-ghost btn-sm" type="submit">${icon('plus')} Add</button>
          </form>
          ${view.venues.length ? `<div class="venue-list">
            ${view.venues.map((venue) => `<div class="venue-row">
              <span class="pin">${icon('pin')}</span>
              <div class="vinfo"><strong>${esc(venue.name)}</strong><span>${esc(venue.address || 'No address')}</span></div>
              <button type="button" class="btn-icon" data-action="delete-venue" data-id="${venue.id}" title="Delete venue" aria-label="Delete ${esc(venue.name)}">${icon('trash')}</button>
            </div>`).join('')}
          </div>` : `<p class="small muted">No venues yet. Add the first one above.</p>`}
        </section>
      </div>

      <div class="stack" style="gap:18px">
        <section class="panel">
          <div class="panel-head">
            <div><h2>Share</h2><p>Everything a captain needs.</p></div>
          </div>
          <div class="code-list">
            <div class="code-row">
              <div><div class="code-label">Host code · private</div><span class="code">${esc(tournament.hostCode)}</span></div>
              <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(tournament.hostCode)}" title="Copy host code" aria-label="Copy private host code">${icon('copy')}</button>
            </div>
            <div class="code-row">
              <div><div class="code-label">Public code</div><span class="code">${esc(tournament.publicCode)}</span></div>
              <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(tournament.publicCode)}" title="Copy public code" aria-label="Copy public code">${icon('copy')}</button>
            </div>
            <div class="code-row">
              <div><div class="code-label">Public page</div><span class="small muted">Anyone can view</span></div>
              <a class="btn-icon" href="#/t/${encodeURIComponent(tournament.publicCode)}" target="_blank" rel="noopener" title="Open public page" aria-label="Open public tournament page in a new tab">${icon('external')}</a>
            </div>
          </div>
          <div class="stack" style="gap:8px;margin-top:14px">
            <button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="copy-invite">${icon('link')} Copy captain invite</button>
            <a class="btn btn-ghost btn-block" style="justify-content:flex-start" href="#/t/${encodeURIComponent(tournament.publicCode)}" target="_blank" rel="noopener">${icon('external')} Open public page</a>
            <button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="export">${icon('download')} Download backup</button>
            <button type="button" class="btn btn-ghost btn-block" style="justify-content:flex-start" data-action="rotate-host-code">${icon('refresh')} Rotate host code</button>
          </div>
        </section>

        <section class="panel danger-zone">
          <div class="panel-head">
            <div><h2 style="color:#ff9c9c">Danger zone</h2><p>Deleting a tournament cannot be undone.</p></div>
          </div>
          <button type="button" class="btn btn-danger btn-block" data-action="delete-tournament">${icon('trash')} Delete this tournament</button>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div><h2>Recent activity</h2><p>The last changes made by the host desk.</p></div>
            <span class="badge">${(view.activity || []).length}</span>
          </div>
          ${(view.activity || []).length ? `<div class="stack" style="gap:10px">
            ${view.activity.map((entry) => `<div class="row" style="gap:10px;align-items:flex-start">
              <span class="small muted" style="flex:0 0 84px">${esc(fmtDateTime(entry.created_at))}</span>
              <span class="small"><strong style="color:var(--text);font-weight:600">${esc(entry.action)}</strong>${entry.detail ? ` · ${esc(entry.detail)}` : ''}</span>
            </div>`).join('')}
          </div>` : '<p class="small muted">No activity recorded yet.</p>'}
        </section>
      </div>
    </div>`;
}
