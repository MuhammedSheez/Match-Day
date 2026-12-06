'use strict';

/* ==========================================================================
   Modals and editors
   ========================================================================== */

function openAddTeamModal() {
  const view = state.host;
  const isGroups = view.tournament.format === 'groups_knockout';
  openModal({
    title: 'Add a team',
    subtitle: 'Use this when a captain is not registering through the site.',
    size: 'wide',
    body: `<form data-form="add-team">
      <div class="form-grid">
        <div class="field">
          <label for="add-team-name">Team name</label>
          <input id="add-team-name" name="name" required maxlength="60" placeholder="e.g. Falcons" autofocus>
        </div>
        <div class="field">
          <label for="add-team-status">Status</label>
          <select id="add-team-status" name="status">
            <option value="approved">Approved</option>
            <option value="pending">Pending</option>
          </select>
        </div>
        <div class="field">
          <label for="add-team-captain">Captain name</label>
          <input id="add-team-captain" name="captainName" maxlength="80" placeholder="Captain name">
        </div>
        <div class="field">
          <label for="add-team-phone">Phone</label>
          <input id="add-team-phone" name="captainPhone" maxlength="30" placeholder="+966 …">
        </div>
        ${isGroups ? `<div class="field">
          <label for="add-team-group">Group</label>
          <select id="add-team-group" name="group">${groupOptionsHTML(view.groups)}</select>
        </div>` : ''}
      </div>
      <div class="section-title" style="margin-top:20px">
        <h2>Squad</h2>
        <span class="hint">Optional</span>
      </div>
      ${squadEditorHTML([])}
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-primary" data-submit-form="add-team">${icon('plus')} Add team</button>`
  });
}

function openManageTeamModal(teamId) {
  const view = state.host;
  const team = view.teams.find((entry) => entry.id === teamId);
  if (!team) return;
  const isGroups = view.tournament.format === 'groups_knockout';
  openModal({
    title: team.name,
    subtitle: `Team code ${team.code} · ${pluralize(team.players.length, 'player')}`,
    size: 'wide',
    body: `<form data-form="edit-team" data-team-id="${team.id}">
      <div class="form-grid">
        <div class="field">
          <label for="edit-team-name">Team name</label>
          <input id="edit-team-name" name="name" required maxlength="60" value="${esc(team.name)}">
        </div>
        <div class="field">
          <label for="edit-team-status">Status</label>
          <select id="edit-team-status" name="status">
            ${['pending', 'approved', 'rejected'].map((status) =>
              `<option value="${status}" ${team.status === status ? 'selected' : ''}>${esc(TEAM_STATUS_LABELS[status])}</option>`
            ).join('')}
          </select>
        </div>
        <div class="field">
          <label for="edit-team-captain">Captain name</label>
          <input id="edit-team-captain" name="captainName" maxlength="80" value="${esc(team.captainName || '')}">
        </div>
        <div class="field">
          <label for="edit-team-phone">Phone</label>
          <input id="edit-team-phone" name="captainPhone" maxlength="30" value="${esc(team.captainPhone || '')}">
        </div>
        ${isGroups ? `<div class="field">
          <label for="edit-team-group">Group</label>
          <select id="edit-team-group" name="group">${groupOptionsHTML(view.groups, team.group)}</select>
        </div>` : ''}
        <div class="field">
          <label>Team code</label>
          <div class="row gap-6">
            <span class="code">${esc(team.code)}</span>
            <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(team.code)}" title="Copy code">${icon('copy')}</button>
          </div>
        </div>
      </div>
      <div class="section-title" style="margin-top:20px">
        <h2>Squad</h2>
        <span class="hint">${pluralize(team.players.length, 'player')} on file</span>
      </div>
      ${squadEditorHTML(team.players)}
      <p class="form-note" style="margin-top:10px">Saving replaces the squad with what is listed above.</p>
    </form>`,
    footer: `<button type="button" class="btn btn-danger btn-sm" data-action="delete-team" data-id="${team.id}">${icon('trash')} Delete</button>
      <div class="spacer"></div>
      <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-primary" data-submit-form="edit-team">Save team</button>`
  });
}

function openDrawModal(defaults = {}) {
  const view = state.host;
  const existing = view.matches.filter((match) => match.stage === 'group').length;
  const chosenGroups = Number(defaults.groupCount) || view.tournament.groupCount;
  const chosenQualifiers = Number(defaults.qualifiersPerGroup) || view.tournament.qualifiersPerGroup;
  openModal({
    title: existing ? 'Redraw the groups' : 'Draw the groups',
    subtitle: 'Approved teams are shuffled evenly across the groups.',
    size: 'narrow',
    body: `<form data-form="draw-groups">
      <div class="field">
        <label for="draw-count">Number of groups</label>
        <select id="draw-count" name="groupCount">
          ${[1, 2, 3, 4, 5, 6, 7, 8].map((count) =>
            `<option value="${count}" ${count === chosenGroups ? 'selected' : ''}>${count} ${count === 1 ? 'group' : 'groups'}</option>`
          ).join('')}
        </select>
      </div>
      <div class="field" style="margin-top:12px">
        <label for="draw-qualifiers">Qualify per group</label>
        <select id="draw-qualifiers" name="qualifiersPerGroup">
          ${[1, 2, 3, 4].map((count) =>
            `<option value="${count}" ${count === chosenQualifiers ? 'selected' : ''}>${count} ${count === 1 ? 'team' : 'teams'}</option>`
          ).join('')}
        </select>
        <span class="field-hint">The top teams in each group advance to the knockout bracket.</span>
      </div>
      ${existing ? `<div class="warning-box" style="margin-top:14px">
        ${icon('alert')}<span>This removes all ${pluralize(existing, 'existing group match')} and their scores. The knockout bracket is not touched.</span>
      </div>` : `<p class="form-note" style="margin-top:12px">You can move teams between groups after the draw.</p>`}
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-primary" data-submit-form="draw-groups">${icon('grid')} Draw groups</button>`
  });
}

function openMatchModal(match = null) {
  const view = state.host;
  const editing = Boolean(match);
  const isKnockout = editing && match.stage !== 'group';
  const approved = view.teams.filter((team) => team.status === 'approved');
  const teamOptions = (selected, group) => `<option value="">Select team</option>` + approved
    .filter((team) => !group || team.group === group)
    .map((team) =>
      `<option value="${team.id}" ${selected === team.id ? 'selected' : ''}>${esc(team.name)}${team.group ? ` — Group ${esc(team.group)}` : ''}</option>`
    ).join('');
  const defaultGroup = match ? match.group : (view.groups.find((group) => group.teams.length) || view.groups[0] || {}).name || '';
  const defaultStatus = match ? match.status : 'scheduled';
  const statusOptions = ['scheduled', 'live', 'finished'].map((status) =>
    `<option value="${status}" ${defaultStatus === status ? 'selected' : ''}>${esc(MATCH_STATUS_LABELS[status])}</option>`
  ).join('');
  const venueOptions = `<option value="">Venue TBC</option>` + view.venues.map((venue) =>
    `<option value="${venue.id}" ${match && match.venueId === venue.id ? 'selected' : ''}>${esc(venue.name)}</option>`
  ).join('');
  const groupSelect = view.tournament.format === 'groups_knockout'
    ? `<div class="field">
        <label for="match-group">Group</label>
        <select id="match-group" name="group" data-change="match-group">${groupOptionsHTML(view.groups, defaultGroup)}</select>
      </div>`
    : '';

  const teamFields = isKnockout
    ? `<div class="info-box span-2">${icon('bracket')}<span>This knockout match is carried by the bracket. Teams update automatically when the previous round is decided.</span></div>`
    : `<div class="field">
        <label for="match-team-a">Team A</label>
        <select id="match-team-a" name="teamAId" required>${teamOptions(match ? match.teamA && match.teamA.id : '', defaultGroup)}</select>
      </div>
      <div class="field">
        <label for="match-team-b">Team B</label>
        <select id="match-team-b" name="teamBId" required>${teamOptions(match ? match.teamB && match.teamB.id : '', defaultGroup)}</select>
      </div>`;

  openModal({
    title: editing ? 'Manage match' : 'Add a match',
    subtitle: editing ? `${stageText(match)}${match.round && match.stage === 'group' ? ' · Round ' + match.round : ''}` : 'Create a group fixture and set its details.',
    size: 'wide',
    body: `<form data-form="save-match" data-match-id="${editing ? match.id : ''}" data-knockout="${isKnockout ? '1' : '0'}">
      <div class="form-grid">
        ${teamFields}
        ${groupSelect}
        <div class="field">
          <label for="match-round">Round</label>
          <input id="match-round" name="round" type="number" min="1" max="30" value="${match ? match.round || 1 : 1}">
        </div>
        <div class="field">
          <label for="match-kickoff">Kickoff</label>
          <input id="match-kickoff" name="kickoff" type="datetime-local" value="${match ? toLocalInput(match.kickoff) : ''}">
        </div>
        <div class="field">
          <label for="match-venue">Venue</label>
          <select id="match-venue" name="venueId">${venueOptions}</select>
        </div>
        <div class="field">
          <label for="match-status">Status</label>
          <select id="match-status" name="status">${statusOptions}</select>
        </div>
        <div class="field">
          <label for="match-score-a">Score — Team A</label>
          <input id="match-score-a" name="scoreA" type="number" min="0" max="999" value="${match && match.scoreA !== null && match.scoreA !== undefined ? match.scoreA : ''}" placeholder="–">
        </div>
        <div class="field">
          <label for="match-score-b">Score — Team B</label>
          <input id="match-score-b" name="scoreB" type="number" min="0" max="999" value="${match && match.scoreB !== null && match.scoreB !== undefined ? match.scoreB : ''}" placeholder="–">
        </div>
        ${isKnockout ? `<div class="field">
          <label for="match-pen-a">Penalties — Team A</label>
          <input id="match-pen-a" name="penaltyA" type="number" min="0" max="99" value="${match && match.penaltyA !== null && match.penaltyA !== undefined ? match.penaltyA : ''}" placeholder="If tied">
        </div>
        <div class="field">
          <label for="match-pen-b">Penalties — Team B</label>
          <input id="match-pen-b" name="penaltyB" type="number" min="0" max="99" value="${match && match.penaltyB !== null && match.penaltyB !== undefined ? match.penaltyB : ''}" placeholder="If tied">
        </div>` : ''}
        <div class="field span-2">
          <label for="match-notes">Notes</label>
          <input id="match-notes" name="notes" maxlength="500" value="${esc(match ? match.notes || '' : '')}" placeholder="Pitch number, kit colour, anything the teams should know">
        </div>
      </div>
      ${isKnockout ? `<p class="form-note" style="margin-top:10px">A knockout match cannot end level. Add a penalty score to decide it.</p>` : ''}
    </form>`,
    footer: `${editing ? `<button type="button" class="btn btn-danger btn-sm" data-action="delete-match" data-id="${match.id}">${icon('trash')} Delete</button>` : ''}
      <div class="spacer"></div>
      <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-primary" data-submit-form="save-match">${editing ? 'Save match' : 'Add match'}</button>`
  });
}

function openAutoScheduleModal() {
  const view = state.host;
  const unscheduled = view.matches.filter((match) => !match.kickoff && match.status !== 'bye');
  if (!unscheduled.length) {
    toast('Every match already has a kickoff time.', 'info');
    return;
  }
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(18, 0, 0, 0);
  openModal({
    title: 'Auto-schedule matches',
    subtitle: `${pluralize(unscheduled.length, 'match')} still need a kickoff time.`,
    body: `<form data-form="auto-schedule">
      <div class="form-grid">
        <div class="field">
          <label for="auto-start">First kickoff</label>
          <input id="auto-start" name="startAt" type="datetime-local" required value="${toLocalInput(tomorrow.toISOString())}">
        </div>
        <div class="field">
          <label for="auto-interval">Minutes between slots</label>
          <input id="auto-interval" name="intervalMinutes" type="number" min="5" max="720" value="${view.tournament.matchMinutes}" required>
        </div>
      </div>
      <div class="field" style="margin-top:14px">
        <label>Venues to use</label>
        ${view.venues.length ? `<div class="stack" style="gap:7px">
          ${view.venues.map((venue) => `<label class="checkline"><input type="checkbox" name="venueIds" value="${venue.id}" checked> <span><strong style="color:var(--text);font-weight:500">${esc(venue.name)}</strong>${venue.address ? ` · ${esc(venue.address)}` : ''}</span></label>`).join('')}
        </div>` : `<p class="small muted">No venues added yet. Matches will be scheduled without a venue.</p>`}
      </div>
      <p class="form-note" style="margin-top:14px">Matches fill the earliest slot across all selected venues, then move forward by the interval. Each match is ${view.tournament.matchMinutes} minutes with at least ${view.tournament.restMinutes} minutes of rest, so overlapping kickoffs are rejected. Existing kickoff times are left alone, and later knockout rounds wait until their teams are decided.</p>
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-primary" data-submit-form="auto-schedule">${icon('clock')} Schedule ${unscheduled.length} matches</button>`
  });
}

function openDeleteTournamentModal() {
  const view = state.host;
  openModal({
    title: 'Delete this tournament?',
    subtitle: 'This removes teams, squads, fixtures and results permanently.',
    size: 'narrow',
    body: `<div class="warning-box" style="margin-bottom:16px">
      ${icon('alert')}<span>You are about to delete <strong>${esc(view.tournament.name)}</strong>. There is no undo.</span>
    </div>
    <form data-form="delete-tournament">
      <div class="field">
        <label for="delete-confirm">Type DELETE to confirm</label>
        <input id="delete-confirm" name="confirm" required autocomplete="off" placeholder="DELETE">
      </div>
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-danger" data-submit-form="delete-tournament">${icon('trash')} Delete tournament</button>`
  });
}

function openSquadModal() {
  const view = state.team;
  if (!view) return;
  const me = view.myTeam;
  openModal({
    title: 'Your squad',
    subtitle: `${me.name} · ${pluralize(me.players.length, 'player')} on file`,
    size: 'wide',
    body: `<form data-form="squad-team">
      ${squadEditorHTML(me.players)}
      <p class="form-note" style="margin-top:12px">Your host sees this list. Changes are saved immediately when you submit.</p>
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
      <button type="button" class="btn btn-primary" data-submit-form="squad-team">${icon('check')} Save squad</button>`
  });
}
