'use strict';

/* ==========================================================================
   Actions and form handlers
   ========================================================================== */

function applyHostView(payload, options = {}) {
  const view = payload && payload.view ? payload.view : payload;
  if (!view || !view.tournament) throw new Error('The server returned an unexpected response.');
  state.host = view;
  if (options.tab) state.hostTab = options.tab;
  if (options.close !== false) closeModal();
  renderHostDashboard();
  if (options.message) toast(options.message, 'success');
}


async function seasonAdminApi(path, options) {
  const seasonHost = state.seasonHostCode || localStorage.getItem(LS.seasonHost) || '';
  if (!seasonHost) throw new Error('Open the private Season 01 host board first.');
  const authHeaders = { 'x-season-host-code': seasonHost };
  return api(path, Object.assign({}, options, { headers: Object.assign(authHeaders, (options && options.headers) || {}) }));
}

async function seasonSetAppStatus(id, status) {
  try {
    await seasonAdminApi(`/season/admin/applications/${encodeURIComponent(id)}/status`, { method: 'POST', body: { status } });
    toast('Application updated: ' + status.replace(/_/g, ' '), 'success');
    await refreshSeasonAdminUI();
  } catch (err) {
    toast(err.message, 'error');
  }
}

function inviteText() {
  const view = state.host;
  if (!view) return '';
  return `${view.tournament.name} — join on Matchday\n${location.origin}/#/join/${view.tournament.publicCode}\nTournament code: ${view.tournament.publicCode}`;
}

function openCredentialsModal(hostCode, publicCode, name) {
  openModal({
    title: 'Your tournament is live',
    subtitle: name,
    size: 'narrow',
    body: `<div class="warning-box" style="margin-bottom:16px">
      ${icon('key')}<span><strong>Save your host code.</strong> It is the only way back into this dashboard. The public code is safe to share with captains.</span>
    </div>
    <div class="code-list">
      <div class="code-row">
        <div><div class="code-label">Host code · private</div><span class="code">${esc(hostCode)}</span></div>
        <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(hostCode)}" title="Copy host code" aria-label="Copy host code">${icon('copy')}</button>
      </div>
      <div class="code-row">
        <div><div class="code-label">Public code</div><span class="code">${esc(publicCode)}</span></div>
        <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(publicCode)}" title="Copy public code" aria-label="Copy public code">${icon('copy')}</button>
      </div>
      <div class="code-row">
        <div><div class="code-label">Captain invite</div><span class="small muted">${esc(location.origin)}/#/join/${esc(publicCode)}</span></div>
        <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(`${location.origin}/#/join/${publicCode}`)}" title="Copy invite link" aria-label="Copy captain invite link">${icon('link')}</button>
      </div>
    </div>`,
    footer: `<button type="button" class="btn btn-primary" data-close-modal>Open my dashboard</button>`
  });
}

async function hostPatchTeam(teamId, body, message) {
  const payload = await api(`/host/teams/${teamId}`, { method: 'PATCH', host: true, body });
  applyHostView(payload, { message });
}

async function generateFixtures() {
  const view = state.host;
  const withTeams = view.groups.filter((group) => group.teams.length > 0);
  if (!withTeams.length) {
    toast('Draw the groups before generating fixtures.', 'error');
    return;
  }
  const existing = view.matches.filter((match) => match.stage === 'group').length;
  if (existing) {
    const ok = await confirmDialog({
      title: 'Regenerate group fixtures?',
      message: `This replaces ${pluralize(existing, 'existing group match')} and clears their scores. The knockout bracket is not touched.`,
      confirmLabel: 'Regenerate fixtures',
      tone: 'danger'
    });
    if (!ok) return;
  }
  const payload = await api('/host/group-fixtures', { method: 'POST', host: true, body: { acknowledgeResults: true } });
  applyHostView(payload, { tab: 'matches', message: `${payload.created} group matches generated` });
}

async function generateKnockout() {
  const view = state.host;
  if (!view.qualifiers || view.qualifiers.length < 2) {
    toast('You need at least two qualified teams first.', 'error');
    return;
  }
  if (view.bracket) {
    const ok = await confirmDialog({
      title: 'Regenerate the knockout?',
      message: 'This deletes every knockout match and result, then rebuilds the bracket from the current qualifiers.',
      confirmLabel: 'Regenerate bracket',
      tone: 'danger'
    });
    if (!ok) return;
  }
  const payload = await api('/host/knockout', { method: 'POST', host: true, body: { acknowledgeResults: true } });
  applyHostView(payload, { tab: 'bracket', message: 'Knockout bracket generated' });
}

async function resetBracket() {
  const ok = await confirmDialog({
    title: 'Reset the knockout bracket?',
    message: 'This removes every knockout match and result. Group fixtures and standings stay untouched.',
    confirmLabel: 'Reset bracket',
    tone: 'danger'
  });
  if (!ok) return;
  const payload = await api('/host/knockout/reset', { method: 'POST', host: true, body: { acknowledgeResults: true } });
  applyHostView(payload, { tab: 'bracket', message: 'Knockout bracket reset' });
}

async function rotateHostCode() {
  const ok = await confirmDialog({
    title: 'Rotate the host code?',
    message: 'Your current host code stops working immediately. Save the new code before closing the dashboard, because it is the only way back in.',
    confirmLabel: 'Rotate host code',
    tone: 'danger'
  });
  if (!ok) return;
  const payload = await api('/host/rotate-host-code', { method: 'POST', host: true, body: {} });
  if (!payload || !payload.hostCode) throw new Error('The server did not return a new host code.');
  state.hostCode = payload.hostCode;
  localStorage.setItem(LS.host, payload.hostCode);
  applyHostView(payload, { tab: 'settings', message: 'Host code rotated' });
  openCredentialsModal(payload.hostCode, payload.view.tournament.publicCode, payload.view.tournament.name);
}

async function deleteTeam(teamId) {
  const view = state.host;
  const team = view.teams.find((entry) => entry.id === teamId);
  if (!team) return;
  const ok = await confirmDialog({
    title: `Delete ${team.name}?`,
    message: 'The team, its squad and its team code will be removed. Unplayed group fixtures involving it are removed too. A team with a recorded result or a knockout place must be cleared from those matches first.',
    confirmLabel: 'Delete team',
    tone: 'danger'
  });
  if (!ok) return;
  const payload = await api(`/host/teams/${teamId}`, { method: 'DELETE', host: true });
  applyHostView(payload, { message: 'Team deleted' });
}

async function deleteVenue(venueId) {
  const view = state.host;
  const venue = view.venues.find((entry) => entry.id === venueId);
  if (!venue) return;
  const ok = await confirmDialog({
    title: `Delete ${venue.name}?`,
    message: 'Matches using this venue will be left without a ground until you assign another one.',
    confirmLabel: 'Delete venue',
    tone: 'danger'
  });
  if (!ok) return;
  const payload = await api(`/host/venues/${venueId}`, { method: 'DELETE', host: true });
  applyHostView(payload, { tab: 'settings', message: 'Venue deleted' });
}

async function deleteMatch(matchId) {
  const view = state.host;
  const match = view.matches.find((entry) => entry.id === matchId);
  if (!match) return;
  const ok = await confirmDialog({
    title: 'Delete this match?',
    message: `${match.teamA ? match.teamA.name : 'TBD'} vs ${match.teamB ? match.teamB.name : 'TBD'} will be removed, along with its score.`,
    confirmLabel: 'Delete match',
    tone: 'danger'
  });
  if (!ok) return;
  const payload = await api(`/host/matches/${matchId}`, { method: 'DELETE', host: true, body: { acknowledgeResult: true } });
  applyHostView(payload, { tab: 'matches', message: 'Match deleted' });
}

async function exportBackup() {
  const response = await fetch('/api/host/export', { headers: { 'x-host-code': state.hostCode } });
  if (!response.ok) {
    toast('Could not create the backup.', 'error');
    return;
  }
  const blob = await response.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${state.host.tournament.name}`.replace(/[^A-Za-z0-9]+/g, '-').toLowerCase() + '-backup.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  toast('Backup downloaded', 'success');
}

async function exportSeasonCsv() {
  const seasonHost = state.seasonHostCode || localStorage.getItem(LS.seasonHost) || '';
  if (!seasonHost) {
    toast('Open the private Season 01 host board first.', 'error');
    return;
  }
  const headers = { 'x-season-host-code': seasonHost };
  const response = await fetch('/api/season/admin/export', { headers });
  if (!response.ok) {
    let message = 'Could not export the applications.';
    try {
      const data = await response.json();
      if (data && data.error) message = data.error;
    } catch { /* keep default */ }
    toast(message, 'error');
    return;
  }
  const blob = await response.blob();
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'season-01-applications.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  toast('Applications exported', 'success');
}

async function demoHost() {
  state.hostCode = 'DEMO-HOST';
  state.host = null;
  const ok = await loadHost({ silent: true });
  if (!ok) {
    state.hostCode = '';
    localStorage.removeItem(LS.host);
    toast('The demo tournament is not available in this database.', 'error');
    return;
  }
  localStorage.setItem(LS.host, state.hostCode);
  state.hostTab = 'overview';
  if (location.hash === '#/host') renderHostDashboard();
  else location.hash = '#/host';
  toast('Demo tournament loaded — explore as the host.', 'success');
}

async function demoTeam() {
  state.teamCode = 'LIONS';
  state.team = null;
  const ok = await loadTeam({ silent: true });
  if (!ok) {
    state.teamCode = '';
    localStorage.removeItem(LS.team);
    toast('The demo team is not available in this database.', 'error');
    return;
  }
  localStorage.setItem(LS.team, state.teamCode);
  if (location.hash === '#/team') renderTeamDashboard();
  else location.hash = '#/team';
  toast('Demo captain view loaded — you are the Lions.', 'success');
}

function demoPublic() {
  location.hash = '#/t/DEMO-CUP';
}

async function runAction(action, el) {
  switch (action) {
    case 'copy':
      await copyText(el.dataset.copy || '', 'Copied to clipboard');
      break;

    case 'copy-invite':
      if (!state.host) return;
      await copyText(inviteText(), 'Captain invite copied');
      break;

    case 'host-tab':
      state.hostTab = el.dataset.tab || 'overview';
      renderHostDashboard();
      break;

    case 'refresh-host': {
      const ok = await loadHost();
      if (ok) {
        renderHostDashboard();
        toast('Dashboard refreshed', 'success');
      }
      break;
    }

    case 'logout-host':
      state.hostCode = '';
      state.host = null;
      localStorage.removeItem(LS.host);
      if (location.hash === '#/') renderLanding();
      else location.hash = '#/';
      toast('You left the host dashboard.', 'info');
      break;

    case 'demo-host': await demoHost(); break;
    case 'demo-team': await demoTeam(); break;
    case 'demo-public': demoPublic(); break;

    case 'open-team-code': {
      const code = el.dataset.code || '';
      state.teamCode = code;
      localStorage.setItem(LS.team, code);
      closeModal();
      if (location.hash === '#/team') renderTeam();
      else location.hash = '#/team';
      break;
    }

    case 'match-filter':
      state.matchFilter = el.dataset.filter || 'all';
      renderHostDashboard();
      break;

    case 'add-team': openAddTeamModal(); break;
    case 'manage-team': openManageTeamModal(el.dataset.id); break;
    case 'approve-team': await hostPatchTeam(el.dataset.id, { status: 'approved' }, 'Team approved'); break;
    case 'reject-team': {
      const view = state.host;
      const team = view && view.teams.find((entry) => entry.id === el.dataset.id);
      if (!team) break;
      const ok = await confirmDialog({
        title: `Reject ${team.name}?`,
        message: 'The captain will see that their entry was not accepted. You can approve the team again later from the Teams tab.',
        confirmLabel: 'Reject team',
        tone: 'danger'
      });
      if (!ok) break;
      await hostPatchTeam(el.dataset.id, { status: 'rejected' }, 'Team rejected');
      break;
    }
    case 'delete-team': await deleteTeam(el.dataset.id); break;

    case 'draw-groups': {
      const groupField = document.querySelector('#tab-content [name="groupCount"]');
      const qualifierField = document.querySelector('#tab-content [data-qualifiers-select]');
      openDrawModal({
        groupCount: groupField ? Number(groupField.value) : undefined,
        qualifiersPerGroup: qualifierField ? Number(qualifierField.value) : undefined
      });
      break;
    }
    case 'generate-fixtures': await generateFixtures(); break;
    case 'generate-knockout': await generateKnockout(); break;
    case 'reset-bracket': await resetBracket(); break;

    case 'add-match': openMatchModal(null); break;
    case 'edit-match': {
      const match = state.host && state.host.matches.find((entry) => entry.id === el.dataset.id);
      if (match) openMatchModal(match);
      break;
    }
    case 'delete-match': await deleteMatch(el.dataset.id); break;
    case 'auto-schedule': openAutoScheduleModal(); break;
    case 'delete-venue': await deleteVenue(el.dataset.id); break;
    case 'delete-tournament': openDeleteTournamentModal(); break;
    case 'rotate-host-code': await rotateHostCode(); break;
    case 'export': await exportBackup(); break;

    case 'add-player-row': {
      const form = el.closest('form');
      const editor = form && form.querySelector('[data-squad-editor]');
      if (editor) editor.insertAdjacentHTML('beforeend', squadRowHTML());
      break;
    }

    case 'remove-player-row': {
      const row = el.closest('[data-squad-row]');
      if (row) row.remove();
      break;
    }

    case 'refresh-public': {
      if (!state.pubCode) break;
      await renderPublic(state.pubCode);
      if (state.pub) toast('Tournament refreshed', 'success');
      break;
    }

    case 'refresh-team': {
      const ok = await refreshTeam();
      if (ok) toast('Team page refreshed', 'success');
      break;
    }

    case 'edit-squad': openSquadModal(); break;

    case 'add-calendar': {
      const match = state.team && state.team.matches.find((entry) => entry.id === el.dataset.id);
      if (match) downloadICS(match, state.team.tournament.name);
      break;
    }

    case 'logout-team':
      state.teamCode = '';
      state.team = null;
      localStorage.removeItem(LS.team);
      if (location.hash === '#/') renderLanding();
      else location.hash = '#/';
      toast('You left the team view.', 'info');
      break;

    case 'season-toggle-code': {
      const input = document.getElementById('cap-code');
      if (!input) break;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      const label = el.querySelector('span');
      if (label) label.textContent = show ? 'Hide' : 'Show';
      el.setAttribute('aria-label', show ? 'Hide access code' : 'Show access code');
      break;
    }
    case 'season-host-logout':
      state.seasonHostCode = '';
      localStorage.removeItem(LS.seasonHost);
      renderSeasonHostLogin('Signed out.');
      toast('Season 01 host signed out', 'info');
      break;
    case 'season-captain-logout': {
      const token = localStorage.getItem('matchday.seasonCaptainToken') || '';
      localStorage.removeItem('matchday.seasonCaptainToken');
      try { await api('/season/captain/logout', { method: 'POST', headers: { 'x-captain-session': token } }); } catch {}
      renderSeasonCaptainLogin('Signed out.');
      toast('Signed out.', 'info');
      break;
    }
    case 'season-add-player': {
      const rows = document.getElementById('season-squad-rows');
      if (!rows) break;
      const i = rows.querySelectorAll('[data-squad-row]').length;
       rows.insertAdjacentHTML('beforeend', captainSquadRow({ fullName:'', dateOfBirth:'', nationality:'Indian', residenceCity:'Jeddah', school:'', position:'', jerseyNumber:'', isCaptain:false }, i));
      break;
    }
    case 'season-remove-player': {
      const row = el.closest('[data-squad-row]');
      if (row) row.remove();
      break;
    }
    case 'season-admin-refresh': {
      await refreshSeasonAdminUI();
      break;
    }

    case 'season-app-approve':
      await seasonSetAppStatus(el.dataset.id, 'approved');
      break;
    case 'season-app-waitlist':
      await seasonSetAppStatus(el.dataset.id, 'waitlist');
      break;
    case 'season-app-reject':
      await seasonSetAppStatus(el.dataset.id, 'rejected');
      break;
    case 'season-app-correct':
      await seasonSetAppStatus(el.dataset.id, 'needs_correction');
      break;
    case 'season-app-issue-code': {
      try {
        const res = await seasonAdminApi(`/season/admin/applications/${encodeURIComponent(el.dataset.id)}/issue-code`, { method: 'POST' });
        openModal({
          title: 'Captain access code issued',
          subtitle: res.issued.teamName,
          size: 'narrow',
          body: `<p class="muted" style="margin-bottom:14px">Send this code privately to the approved captain. It expires ${esc(fmtDate(res.issued.expiresAt))} and only the hash is stored.</p>
            <div class="code-row"><div><div class="code-label">Reference</div><span class="code">${esc(res.issued.reference)}</span></div></div>
            <div class="code-row" style="margin-top:10px"><div><div class="code-label">Access code</div><span class="code">${esc(res.issued.code)}</span></div></div>
            <p class="form-note" style="margin-top:14px">The code will not be shown again after you close this dialog.</p>`,
          footer: `<button class="btn btn-primary" type="button" data-close-modal>Done</button>`
        });
        await refreshSeasonAdminUI();
      } catch (err) { toast(err.message, 'error'); }
      break;
    }
    case 'season-app-revoke-code': {
      const ok = await confirmDialog({ title: 'Revoke captain code?', message: 'The captain will be signed out and their current code will stop working.', confirmLabel: 'Revoke code', tone: 'danger' });
      if (!ok) break;
      try {
        await seasonAdminApi(`/season/admin/applications/${encodeURIComponent(el.dataset.id)}/revoke-code`, { method: 'POST' });
        toast('Captain code revoked', 'success');
        await refreshSeasonAdminUI();
      } catch (err) { toast(err.message, 'error'); }
      break;
    }
    case 'season-squad-lock': {
      const locked = el.dataset.locked !== '1';
      try {
        await seasonAdminApi(`/season/admin/applications/${encodeURIComponent(el.dataset.id)}/squad-lock`, { method: 'POST', body: { locked } });
        toast(locked ? 'Squad locked' : 'Squad unlocked', 'success');
        await refreshSeasonAdminUI();
      } catch (err) { toast(err.message, 'error'); }
      break;
    }
    case 'season-app-payment': {
      const select = document.querySelector(`[data-payment-for="${el.dataset.id}"]`);
      const paymentStatus = select ? select.value : '';
      try {
        await seasonAdminApi(`/season/admin/applications/${encodeURIComponent(el.dataset.id)}/payment`, { method: 'POST', body: { paymentStatus, note: '' } });
        toast('Payment status updated', 'success');
        await refreshSeasonAdminUI();
      } catch (err) { toast(err.message, 'error'); }
      break;
    }

    default:
      break;
  }
}

/* ==========================================================================
   Forms
   ========================================================================== */
function setFormBusy(form, busy) {
  const selector = form.dataset.form ? `[data-submit-form="${form.dataset.form}"]` : '';
  const button = (selector && document.querySelector(selector)) || form.querySelector('button[type="submit"]');
  if (!button) return () => {};
  const original = button.innerHTML;
  button.disabled = busy;
  if (busy) button.innerHTML = 'Working…';
  return () => {
    button.disabled = false;
    button.innerHTML = original;
  };
}

async function handleForm(form) {
  const kind = form.dataset.form;
  const data = new FormData(form);
  const get = (key) => String(data.get(key) || '').trim();
  let resetBusy = () => {};
  try {
    switch (kind) {
      case 'create-tournament': {
        const name = get('name');
        const format = get('format') || 'groups_knockout';
        if (name.length < 2) throw new Error('Give the tournament a name.');
        resetBusy = setFormBusy(form, true);
        const response = await api('/tournaments', { method: 'POST', body: { name, format } });
        state.hostCode = response.hostCode;
        state.host = response.tournament;
        state.hostTab = 'overview';
        localStorage.setItem(LS.host, state.hostCode);
        toast('Tournament created', 'success');
        if (location.hash === '#/host') {
          renderHostDashboard();
        } else {
          state.keepModal = true;
          location.hash = '#/host';
        }
        openCredentialsModal(response.hostCode, response.publicCode, response.tournament.tournament.name);
        break;
      }

      case 'season-host-lookup': {
        const code = get('code').toUpperCase();
        if (!code) throw new Error('Enter the Season 01 host code.');
        resetBusy = setFormBusy(form, true);
        const response = await api('/season/admin', { headers: { 'x-season-host-code': code } });
        if (!response || !response.season) throw new Error('That Season 01 host code was not found.');
        state.seasonHostCode = code;
        localStorage.setItem(LS.seasonHost, code);
        toast('Season 01 host board opened', 'success');
        renderSeasonHost();
        break;
      }

      case 'host-lookup': {
        const code = get('code').toUpperCase();
        if (!code) throw new Error('Enter your host code.');
        resetBusy = setFormBusy(form, true);
        state.hostCode = code;
        state.host = null;
        const ok = await loadHost({ silent: true });
        if (!ok) {
          state.hostCode = '';
          throw new Error('That host code was not found. Check the code and try again.');
        }
        localStorage.setItem(LS.host, code);
        state.hostTab = 'overview';
        toast('Welcome back', 'success');
        if (location.hash === '#/host') renderHostDashboard();
        else location.hash = '#/host';
        break;
      }

      case 'team-lookup': {
        const code = get('code').toUpperCase();
        if (!code) throw new Error('Enter your team code.');
        resetBusy = setFormBusy(form, true);
        state.teamCode = code;
        state.team = null;
        const ok = await loadTeam({ silent: true });
        if (!ok) {
          state.teamCode = '';
          throw new Error('That team code was not found. Ask your host for the correct code.');
        }
        localStorage.setItem(LS.team, code);
        toast('Team found', 'success');
        if (location.hash === '#/team') renderTeamDashboard();
        else location.hash = '#/team';
        break;
      }

      case 'join-team': {
        const publicCode = get('publicCode').toUpperCase();
        const teamName = get('teamName');
        if (!publicCode) throw new Error('Enter the tournament code from your host.');
        if (teamName.length < 2) throw new Error('Enter your team name.');
        resetBusy = setFormBusy(form, true);
        const players = parseSquadText(get('squad'));
        const response = await api('/teams/join', {
          method: 'POST',
          body: {
            publicCode,
            teamName,
            captainName: get('captainName'),
            captainPhone: get('captainPhone'),
            players
          }
        });
        form.reset();
        openModal({
          title: 'Team submitted',
          subtitle: response.tournament.name,
          size: 'narrow',
          body: `<p class="muted" style="margin-bottom:16px">Your team is waiting for the host to approve it. Save your team code — you will use it every time you open the site.</p>
            <div class="code-row">
              <div><div class="code-label">${esc(response.team.name)} · team code</div><span class="code" style="font-size:1rem">${esc(response.team.code)}</span></div>
              <button type="button" class="btn-icon" data-action="copy" data-copy="${esc(response.team.code)}" title="Copy team code">${icon('copy')}</button>
            </div>
            <p class="form-note" style="margin-top:14px">You can still edit your squad before the host approves you.</p>`,
          footer: `<button type="button" class="btn btn-ghost" data-close-modal>Close</button>
            <button type="button" class="btn btn-primary" data-action="open-team-code" data-code="${esc(response.team.code)}">${icon('shield')} Open my team page</button>`
        });
        break;
      }

      case 'add-team': {
        const name = get('name');
        if (name.length < 2) throw new Error('Enter a team name.');
        resetBusy = setFormBusy(form, true);
        const payload = await api('/host/teams', {
          method: 'POST',
          host: true,
          body: {
            name,
            status: get('status') || 'approved',
            captainName: get('captainName'),
            captainPhone: get('captainPhone'),
            group: get('group') || null,
            players: readSquad(form)
          }
        });
        applyHostView(payload, { tab: 'teams', message: 'Team added' });
        break;
      }

      case 'edit-team': {
        const teamId = form.dataset.teamId;
        resetBusy = setFormBusy(form, true);
        const payload = await api(`/host/teams/${teamId}`, {
          method: 'PATCH',
          host: true,
          body: {
            name: get('name'),
            status: get('status'),
            captainName: get('captainName'),
            captainPhone: get('captainPhone'),
            group: get('group') || null,
            players: readSquad(form)
          }
        });
        applyHostView(payload, { tab: 'teams', message: 'Team updated' });
        break;
      }

      case 'draw-groups': {
        const groupView = state.host;
        const hasFinishedGroups = Boolean(groupView) && groupView.matches.some(
          (match) => match.stage === 'group' && match.status === 'finished'
        );
        if (hasFinishedGroups) {
          const ok = await confirmDialog({
            title: 'Discard finished group results?',
            message: 'Redrawing the groups removes every group fixture and its recorded results. The knockout bracket is not touched.',
            confirmLabel: 'Discard and redraw',
            tone: 'danger'
          });
          if (!ok) return;
        }
        resetBusy = setFormBusy(form, true);
        const payload = await api('/host/draw-groups', {
          method: 'POST',
          host: true,
          body: {
            groupCount: Number(get('groupCount')),
            qualifiersPerGroup: Number(get('qualifiersPerGroup')) || undefined,
            acknowledgeResults: true
          }
        });
        applyHostView(payload, { tab: 'groups', message: 'Groups drawn' });
        break;
      }

      case 'save-match': {
        const matchId = form.dataset.matchId;
        const knockout = form.dataset.knockout === '1';
        const status = get('status') || 'scheduled';
        const scoreA = get('scoreA');
        const scoreB = get('scoreB');
        if (status === 'finished' && (scoreA === '' || scoreB === '')) {
          throw new Error('Add both scores before marking the match as full time.');
        }
        const body = {
          group: get('group') || null,
          round: Number(get('round')) || 1,
          kickoff: get('kickoff') ? localInputToISO(get('kickoff')) : null,
          venueId: get('venueId') || null,
          status,
          scoreA: scoreA === '' ? null : Number(scoreA),
          scoreB: scoreB === '' ? null : Number(scoreB),
          penaltyA: get('penaltyA') === '' ? null : Number(get('penaltyA')),
          penaltyB: get('penaltyB') === '' ? null : Number(get('penaltyB')),
          notes: get('notes')
        };
        if (matchId) {
          const existingMatch = state.host && state.host.matches.find((entry) => entry.id === matchId);
          if (existingMatch && existingMatch.status === 'finished') body.acknowledgeResult = true;
        }
        if (!knockout) {
          body.teamAId = get('teamAId');
          body.teamBId = get('teamBId');
          if (!body.teamAId || !body.teamBId) throw new Error('Choose both teams.');
          if (body.teamAId === body.teamBId) throw new Error('A team cannot play itself.');
        }
        resetBusy = setFormBusy(form, true);
        const payload = await api(matchId ? `/host/matches/${matchId}` : '/host/matches', {
          method: matchId ? 'PATCH' : 'POST',
          host: true,
          body
        });
        applyHostView(payload, { tab: 'matches', message: matchId ? 'Match updated' : 'Match added' });
        break;
      }

      case 'auto-schedule': {
        const venueIds = data.getAll('venueIds').map(String);
        const startAt = get('startAt');
        if (!startAt) throw new Error('Choose the first kickoff time.');
        resetBusy = setFormBusy(form, true);
        const payload = await api('/host/auto-schedule', {
          method: 'POST',
          host: true,
          body: {
            startAt: localInputToISO(startAt),
            intervalMinutes: Number(get('intervalMinutes')),
            venueIds
          }
        });
        applyHostView(payload, { tab: 'matches', message: `${payload.scheduled} matches scheduled${payload.deferred ? `, ${payload.deferred} waiting on earlier results` : ''}` });
        break;
      }

      case 'settings': {
        resetBusy = setFormBusy(form, true);
        const payload = await api('/host/tournament', {
          method: 'PATCH',
          host: true,
          body: {
            name: get('name'),
            status: get('status'),
            format: get('format'),
            groupCount: Number(get('groupCount')),
            qualifiersPerGroup: Number(get('qualifiersPerGroup')),
            pointsWin: Number(get('pointsWin')),
            pointsDraw: Number(get('pointsDraw')),
            pointsLoss: Number(get('pointsLoss')),
            tiebreakOrder: get('tiebreakOrder') || 'goal_diff,goals_for,name',
            matchMinutes: Number(get('matchMinutes')),
            restMinutes: Number(get('restMinutes'))
          }
        });
        applyHostView(payload, { tab: 'settings', message: 'Settings saved' });
        break;
      }

      case 'add-venue': {
        resetBusy = setFormBusy(form, true);
        const payload = await api('/host/venues', {
          method: 'POST',
          host: true,
          body: { name: get('name'), address: get('address') }
        });
        applyHostView(payload, { tab: 'settings', message: 'Venue added' });
        break;
      }

      case 'delete-tournament': {
        if (get('confirm') !== 'DELETE') throw new Error('Type DELETE to confirm.');
        resetBusy = setFormBusy(form, true);
        await api('/host/tournament', { method: 'DELETE', host: true, body: { confirm: 'DELETE' } });
        localStorage.removeItem(LS.host);
        state.hostCode = '';
        state.host = null;
        closeModal();
        toast('Tournament deleted', 'success');
        if (location.hash === '#/') renderLanding();
        else location.hash = '#/';
        break;
      }

      case 'squad-team': {
        resetBusy = setFormBusy(form, true);
        const players = readSquad(form);
        await api(`/team/${encodeURIComponent(state.teamCode)}/squad`, {
          method: 'PUT',
          body: { players }
        });
        closeModal();
        const ok = await loadTeam();
        if (ok) renderTeamDashboard();
        toast('Squad saved', 'success');
        break;
      }

      case 'season-apply': {
        resetBusy = setFormBusy(form, true);
        const body = {
          fullName: get('fullName'),
          dateOfBirth: get('dateOfBirth'),
          school: get('school'),
          nationality: get('nationality'),
          residenceCity: get('residenceCity'),
          phone: get('phone'),
          email: get('email'),
          teamName: get('teamName'),
          preferredRole: get('preferredRole'),
          guardianName: get('guardianName'),
          guardianPhone: get('guardianPhone'),
          experience: get('experience'),
          notes: get('notes'),
          eligibilityConfirmed: form.querySelector('[name="eligibilityConfirmed"]').checked,
          guardianConfirmed: form.querySelector('[name="guardianConfirmed"]').checked
        };
        const res = await api('/season/apply', { method: 'POST', body });
        openModal({
          title: 'Application submitted',
          subtitle: 'Matchday Cup — Season 01',
          size: 'narrow',
          body: '<p class="muted" style="margin-bottom:14px">Your captain application was received. Save your reference for follow-up.</p>' +
            '<div class="code-row"><div><div class="code-label">Application reference</div><span class="code">' + esc(res.application.reference) + '</span></div></div>' +
            '<p class="form-note" style="margin-top:14px">Status: pending review. If approved, the organizer will give you a private captain access code. No payment was collected.</p>',
          footer: '<a class="btn btn-primary" href="#/season/season-01" data-close-modal>Back to Season 01</a>'
        });
        form.reset();
        break;
      }

      case 'season-captain-login': {
        resetBusy = setFormBusy(form, true);
        const res = await api('/season/captain/login', { method: 'POST', body: { reference: get('reference'), code: get('code') } });
        localStorage.setItem('matchday.seasonCaptainToken', res.token);
        toast('Signed in', 'success');
        await renderSeasonCaptain();
        break;
      }

      case 'season-save-squad': {
        const token = localStorage.getItem('matchday.seasonCaptainToken') || '';
        if (!token) throw new Error('Please sign in again.');
        resetBusy = setFormBusy(form, true);
        const rows = Array.from(form.querySelectorAll('[data-squad-row]'));
        const players = rows.map((row, i) => {
          const q = (name) => { const el = row.querySelector('[name="' + name + '_' + i + '"]'); return el ? String(el.value || '').trim() : ''; };
          const cap = form.querySelector('[name="p_captain"]:checked');
          return {
            fullName: q('p_name'),
            dateOfBirth: q('p_dob'),
            nationality: q('p_nationality'),
            residenceCity: q('p_city'),
            school: q('p_school'),
            position: q('p_pos'),
            jerseyNumber: q('p_jersey') === '' ? null : Number(q('p_jersey')),
            isCaptain: cap ? Number(cap.value) === i : i === 0
          };
        }).filter(p => p.fullName);
        await api('/season/captain/squad', { method: 'PUT', headers: { 'x-captain-session': token }, body: { players } });
        toast('Squad saved', 'success');
        await renderSeasonCaptain();
        break;
      }

      case 'season-admin-settings': {
        resetBusy = setFormBusy(form, true);
        const body = {
          status: get('status'),
          published: form.querySelector('[name="published"]').checked,
          applicationsOpen: form.querySelector('[name="applicationsOpen"]').checked,
          captainPortalEnabled: form.querySelector('[name="captainPortalEnabled"]').checked,
          paymentsEnabled: form.querySelector('[name="paymentsEnabled"]').checked,
          showSponsors: form.querySelector('[name="showSponsors"]').checked,
          showAds: form.querySelector('[name="showAds"]').checked,
          teamLimit: Number(get('teamLimit') || 16),
          minPlayers: Number(get('minPlayers') || 7),
          maxPlayers: 9,
           venue: get('venue'),
          applicationFeeAmount: get('applicationFeeAmount'),
          linkedPublicCode: get('linkedPublicCode'),
          registrationWindowStart: get('registrationWindowStart'),
          registrationWindowEnd: get('registrationWindowEnd'),
          seasonStartDate: get('seasonStartDate'),
          formatSummary: get('formatSummary'),
          prizeTitle: get('prizeTitle'),
          prizeAmount: get('prizeAmount'),
          prizeNotes: get('prizeNotes'),
          prizeConfirmed: form.querySelector('[name="prizeConfirmed"]').checked,
          rulesText: get('rulesText'),
          eligibilityText: get('eligibilityText'),
          scheduleNotes: get('scheduleNotes'),
          invitation: {
            enabled: form.querySelector('[name="invitationEnabled"]').checked,
            headline: get('invitationHeadline'),
            tagline: get('invitationTagline'),
            note: get('invitationNote')
          }
        };
        await seasonAdminApi('/season/admin/settings', { method: 'PATCH', body });
        toast('Season settings saved', 'success');
        await refreshSeasonAdminUI();
        break;
      }

      case 'season-admin-announce': {
        resetBusy = setFormBusy(form, true);
        await seasonAdminApi('/season/admin/announcement', { method: 'POST', body: { title: get('title'), body: get('body'), audience: get('audience') } });
        toast('Announcement posted', 'success');
        await refreshSeasonAdminUI();
        break;
      }

      default:
        break;
    }
  } catch (err) {
    toast(err.message || 'Something went wrong.', 'error');
  } finally {
    resetBusy();
  }
}
