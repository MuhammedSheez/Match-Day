'use strict';

/* ==========================================================================
   Router, event wiring, boot
   ========================================================================== */

const LANDING_SECTIONS = new Set(['features', 'how', 'demo', 'create', 'join']);
const SPLASH_MIN_DURATION = 3200;
const splashStartedAt = performance.now();
let splashReleased = false;

function setTitle(text) {
  document.title = text ? `${text} — Matchday` : 'Matchday — Run the tournament, not the group chat';
}

function scrollToId(id, smooth = true) {
  const target = document.getElementById(id);
  if (!target) return false;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: smooth && !reduceMotion ? 'smooth' : 'auto', block: 'start' });
  return true;
}

function closeNavMenus() {
  document.querySelectorAll('.nav-more[open]').forEach((details) => {
    details.open = false;
  });
}

function routeHash() {
  const raw = location.hash || '#/';
  if (!raw.startsWith('#/')) {
    let id = raw.slice(1);
    try {
      id = decodeURIComponent(id);
    } catch {
      id = raw.slice(1);
    }
    if (!id) {
      setTitle('');
      renderLanding();
      return;
    }
    if (document.getElementById(id)) {
      scrollToId(id);
      return;
    }
    if (LANDING_SECTIONS.has(id)) {
      renderLanding({ join: id === 'join' });
      setTitle('');
      setTimeout(() => scrollToId(id), 60);
      return;
    }
    if (id.startsWith('team-')) {
      renderTeam().then(() => setTimeout(() => scrollToId(id), 60));
      return;
    }
    setTitle('');
    renderLanding();
    return;
  }

  const path = raw.slice(1).split('?')[0];
  let match;

  if (path === '/' || path === '') {
    setTitle('');
    renderLanding();
    return;
  }

  if (path === '/host') {
    setTitle('Host dashboard');
    renderHost();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  if (path === '/team') {
    setTitle('Team page');
    renderTeam();
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  match = path.match(/^\/season\/([^/]+)\/?$/);
  if (match) { renderSeason(decodeURIComponent(match[1])); window.scrollTo({ top: 0, behavior: 'auto' }); return; }
  match = path.match(/^\/season\/([^/]+)\/host\/?$/);
  if (match) { renderSeasonHost(decodeURIComponent(match[1])); window.scrollTo({ top: 0, behavior: 'auto' }); return; }
  match = path.match(/^\/season\/([^/]+)\/apply\/?$/);
  if (match) { renderSeasonApply(decodeURIComponent(match[1])); window.scrollTo({ top: 0, behavior: 'auto' }); return; }
  match = path.match(/^\/season\/([^/]+)\/captain\/?$/);
  if (match) { renderSeasonCaptain(decodeURIComponent(match[1])); window.scrollTo({ top: 0, behavior: 'auto' }); return; }

  match = path.match(/^\/join(?:\/([A-Za-z0-9-]+))?$/);
  if (match) {
    state.joinCode = match[1] ? decodeURIComponent(match[1]).toUpperCase() : '';
    state.team = null;
    setTitle('Join a tournament');
    renderLanding({ join: true });
    return;
  }

  match = path.match(/^\/t\/([A-Za-z0-9-]+)$/);
  if (match) {
    setTitle('Tournament');
    renderPublic(decodeURIComponent(match[1]).toUpperCase());
    window.scrollTo({ top: 0, behavior: 'auto' });
    return;
  }

  setTitle('');
  renderLanding();
}

function refreshTeam() {
  if (!state.teamCode) return false;
  return loadTeam({ silent: true }).then((ok) => {
    if (ok) renderTeamDashboard();
    return ok;
  });
}

document.addEventListener('click', async (event) => {
  if (!event.target.closest('.nav-more')) closeNavMenus();

  const close = event.target.closest('[data-close-modal]');
  if (close) {
    event.preventDefault();
    closeModal();
    return;
  }

  const submit = event.target.closest('[data-submit-form]');
  if (submit) {
    event.preventDefault();
    const form = document.querySelector(`form[data-form="${submit.dataset.submitForm}"]`);
    if (form) await handleForm(form);
    return;
  }

  const scrollEl = event.target.closest('[data-scroll]');
  if (scrollEl) {
    event.preventDefault();
    closeNavMenus();
    if (!scrollToId(scrollEl.dataset.scroll)) {
      toast('That section is not available yet.', 'info');
    }
    return;
  }

  const menuItem = event.target.closest('.nav-more-panel a, .nav-more-panel button');
  if (menuItem) closeNavMenus();

  const exportEl = event.target.closest('[data-export]');
  if (exportEl) {
    event.preventDefault();
    try {
      await exportSeasonCsv();
    } catch (err) {
      toast(err.message || 'Could not export the applications.', 'error');
    }
    return;
  }

  const actionEl = event.target.closest('[data-action]');
  if (actionEl) {
    const tag = actionEl.tagName.toLowerCase();
    if (tag === 'a' && actionEl.getAttribute('href') && !actionEl.dataset.action.startsWith('demo-')) {
      return;
    }
    event.preventDefault();
    try {
      await runAction(actionEl.dataset.action, actionEl);
    } catch (err) {
      toast(err.message || 'Something went wrong.', 'error');
    }
  }
});

document.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  await handleForm(form);
});

document.addEventListener('change', async (event) => {
  const settingsFormat = event.target.closest('#settings-format');
  if (settingsFormat) {
    const isGroups = settingsFormat.value === 'groups_knockout';
    document.querySelectorAll('[data-groups-setting]').forEach((field) => {
      field.classList.toggle('hidden', !isGroups);
    });
    return;
  }
  const createFormat = event.target.closest('#tournament-format');
  if (createFormat) {
    const hint = document.querySelector('[data-create-format-hint]');
    if (hint) {
      hint.textContent = createFormat.value === 'knockout'
        ? 'Straight single-elimination bracket. One loss and you are out.'
        : 'Group tables first, then the top teams advance to the knockout bracket.';
    }
    return;
  }
  const groupCountSelect = event.target.closest('[data-change="group-count"]');
  if (groupCountSelect) {
    const qualifiersSelect = document.querySelector('[data-qualifiers-select]');
    const groups = Number(groupCountSelect.value);
    const qualifiers = qualifiersSelect ? Number(qualifiersSelect.value) : (state.host ? state.host.tournament.qualifiersPerGroup : 1);
    const preview = document.querySelector('[data-group-preview]');
    const hasGroupMatches = Boolean(state.host && state.host.matches.some((match) => match.stage === 'group'));
    if (preview) {
      preview.textContent = `${groups} ${groups === 1 ? 'group' : 'groups'} · top ${qualifiers} qualify · ${groups * qualifiers} knockout places${hasGroupMatches ? ' · applied when you redraw' : ''}`;
    }
    return;
  }
  const qualifiersSelect = event.target.closest('[data-qualifiers-select]');
  if (qualifiersSelect) {
    const groupField = document.querySelector('#tab-content [name="groupCount"]');
    qualifiersSelect.disabled = true;
    try {
      const payload = await api('/host/tournament', {
        method: 'PATCH',
        host: true,
        body: {
          qualifiersPerGroup: Number(qualifiersSelect.value),
          ...(groupField ? { groupCount: Number(groupField.value) } : {})
        }
      });
      applyHostView(payload, {
        tab: 'groups',
        message: `Top ${qualifiersSelect.value} per group will qualify`
      });
    } catch (err) {
      qualifiersSelect.disabled = false;
      toast(err.message || 'Could not save the qualification rule.', 'error');
    }
    return;
  }

  const matchGroup = event.target.closest('[data-change="match-group"]');
  if (matchGroup) {
    const group = matchGroup.value;
    const options = `<option value="">Select team</option>` + state.host.teams
      .filter((team) => team.status === 'approved' && (!group || team.group === group))
      .map((team) => `<option value="${team.id}">${esc(team.name)}</option>`)
      .join('');
    for (const id of ['match-team-a', 'match-team-b']) {
      const select = document.getElementById(id);
      if (!select) continue;
      const current = select.value;
      select.innerHTML = options;
      if ([...select.options].some((option) => option.value === current)) select.value = current;
    }
    return;
  }
  const groupSelect = event.target.closest('[data-change="team-group"]');
  if (groupSelect) {
    const teamId = groupSelect.dataset.teamId;
    const group = groupSelect.value;
    groupSelect.disabled = true;
    try {
      const payload = await api(`/host/teams/${teamId}`, { method: 'PATCH', host: true, body: { group: group || null } });
      applyHostView(payload, { tab: 'groups', message: group ? `Team moved to Group ${group}` : 'Team moved to unassigned' });
    } catch (err) {
      groupSelect.disabled = false;
      toast(err.message || 'Could not move that team.', 'error');
    }
  }
});

document.addEventListener('input', (event) => {
  const search = event.target.closest('[data-team-search]');
  if (!search) return;
  const query = search.value.trim().toLowerCase();
  document.querySelectorAll('[data-team-name]').forEach((card) => {
    const name = card.dataset.teamName || '';
    card.classList.toggle('hidden', Boolean(query) && !name.includes(query));
  });
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    if (hasModal()) closeModal();
    return;
  }
  if (event.key === 'Tab' && hasModal()) {
    trapModalFocus(event);
    return;
  }
  if (event.key === 'Enter') {
    const form = event.target.closest('form[data-form]');
    const isTextField = event.target.matches('input:not([type="checkbox"]):not([type="radio"]):not([type="submit"]):not([type="button"])');
    if (form && isTextField && !event.target.closest('textarea') && !event.target.closest('[data-squad-editor]') && !form.querySelector('button[type="submit"]')) {
      event.preventDefault();
      handleForm(form);
      return;
    }
  }
  const target = event.target.closest('[data-action="edit-match"][role="button"]');
  if (target && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    target.click();
  }
});

window.addEventListener('hashchange', () => {
  if (hasModal() && !state.keepModal) closeAllModals();
  state.keepModal = false;
  // Keep the first-screen splash visible for its full presentation. The
  // latest hash is read when the splash releases, so back/forward still works.
  if (splashReleased) routeHash();
});

window.addEventListener('DOMContentLoaded', () => {
  const skip = document.querySelector('.skip-link');
  if (skip) {
    skip.addEventListener('click', (event) => {
      event.preventDefault();
      const main = document.getElementById('main');
      if (!main) return;
      main.focus({ preventScroll: true });
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      main.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
  }
  const releaseSplash = () => {
    if (splashReleased) return;
    splashReleased = true;
    routeHash();
    setInterval(refreshCountdowns, 30000);
  };
  const remaining = Math.max(0, SPLASH_MIN_DURATION - (performance.now() - splashStartedAt));
  window.setTimeout(releaseSplash, remaining);
});
