// The Mindful Pause surface: main pushes one {host, hasRedirect}, this
// document runs the 10-second breathing pause (in/out, 5 s each), then shows
// the two choices. Answers exactly once via browserAPI.mindfulRespond; a
// replacement prompt from main simply restarts the run.
(() => {
  const card = document.getElementById('mindfulCard');
  const hostEl = document.getElementById('mindfulHost');
  const orb = document.getElementById('mindfulOrb');
  const breathEl = document.getElementById('mindfulBreath');
  const actions = document.getElementById('mindfulActions');
  const continueBtn = document.getElementById('mindfulContinue');
  const redirectBtn = document.getElementById('mindfulRedirect');

  const BREATH_HALF_MS = 5000;
  let timers = [];
  let pendingAction = null;

  function clearTimers() {
    for (const timer of timers) clearTimeout(timer);
    timers = [];
  }

  function fadeOrbIn() {
    // Restart the scale transition from its rest state each run.
    orb.classList.remove('breathing');
    void orb.offsetWidth;
    requestAnimationFrame(() => requestAnimationFrame(() => orb.classList.add('breathing')));
  }

  function renderPrompt(payload) {
    clearTimers();
    pendingAction = null;
    if (payload.isPrivate) document.documentElement.dataset.theme = 'private';
    else delete document.documentElement.dataset.theme;
    card.hidden = false;
    card.classList.remove('done');
    actions.hidden = true;
    breathEl.hidden = false;
    hostEl.replaceChildren(
      document.createTextNode(guptaI18n.t('mindful.pausePrompt', { host: payload.host })),
    );
    continueBtn.replaceChildren(
      document.createTextNode(guptaI18n.t('mindful.continue', { host: payload.host })),
    );
    redirectBtn.hidden = !payload.hasRedirect;
    // One full breath cycle per half: in … out …, then the decision.
    breathEl.textContent = guptaI18n.t('mindful.breatheIn');
    fadeOrbIn();
    timers.push(setTimeout(() => {
      breathEl.textContent = guptaI18n.t('mindful.breatheOut');
      orb.classList.remove('breathing');
    }, BREATH_HALF_MS));
    timers.push(setTimeout(() => {
      breathEl.hidden = true;
      card.classList.add('done');
      actions.hidden = false;
      continueBtn.focus();
    }, BREATH_HALF_MS * 2));
  }

  function answer(action) {
    if (pendingAction) return; // one decision per prompt
    pendingAction = action;
    window.browserAPI.mindfulRespond(action);
  }

  continueBtn.addEventListener('click', () => answer('continue'));
  redirectBtn.addEventListener('click', () => answer('redirect'));
  // Enter on the surface continues; Escape is owned by main (dismiss).
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !actions.hidden) answer('continue');
  });

  window.browserAPI.onMindfulPrompt(renderPrompt);
})();
