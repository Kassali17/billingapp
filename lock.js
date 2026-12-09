window.Passcode = (() => {
  const storageKey = 'usm-local-passcode-v1';
  const gate = document.querySelector('#lockGate');
  const form = document.querySelector('#lockForm');
  const title = document.querySelector('#lockTitle');
  const hint = document.querySelector('#lockHint');
  const passInput = document.querySelector('#lockPasscode');
  const confirmLabel = document.querySelector('#confirmPasscodeLabel');
  const confirmInput = document.querySelector('#confirmPasscode');
  const message = document.querySelector('#lockMessage');
  const submit = document.querySelector('#lockSubmit');
  let setupMode = false;
  let resolveReady = null;

  function readSavedPasscode() {
    try { return JSON.parse(localStorage.getItem(storageKey) || 'null'); }
    catch { return null; }
  }
  function toHex(bytes) { return [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, '0')).join(''); }
  function fromHex(value) { return new Uint8Array((value.match(/.{2}/g) || []).map(pair => parseInt(pair, 16))); }
  async function digest(passcode, salt) {
    const key = await window.crypto.subtle.importKey('raw', new TextEncoder().encode(passcode), 'PBKDF2', false, ['deriveBits']);
    const bits = await window.crypto.subtle.deriveBits({ name: 'PBKDF2', salt: fromHex(salt), iterations: 310000, hash: 'SHA-256' }, key, 256);
    return toHex(bits);
  }
  function show(mode) {
    setupMode = mode === 'setup';
    title.textContent = setupMode ? 'Set a passcode' : 'Enter your passcode';
    hint.textContent = setupMode ? 'Create a passcode for this browser, then use it whenever you open the app.' : 'Unlock this browser to continue to your billing app.';
    confirmLabel.classList.toggle('hidden', !setupMode);
    confirmInput.required = setupMode;
    passInput.autocomplete = setupMode ? 'new-password' : 'current-password';
    submit.textContent = setupMode ? 'Set passcode' : 'Unlock app';
    message.textContent = '';
    passInput.value = '';
    confirmInput.value = '';
    gate.classList.remove('hidden');
    setTimeout(() => passInput.focus(), 0);
  }
  function unlock() {
    gate.classList.add('hidden');
    message.textContent = '';
    if (resolveReady) { const done = resolveReady; resolveReady = null; done(); }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const passcode = passInput.value;
    if (passcode.length < 8) { message.textContent = 'Use at least 8 characters.'; return; }
    if (!window.crypto?.subtle) { message.textContent = 'Passcode protection needs a secure HTTPS page.'; return; }
    if (setupMode) {
      if (passcode !== confirmInput.value) { message.textContent = 'The passcodes do not match.'; confirmInput.focus(); return; }
      const salt = toHex(window.crypto.getRandomValues(new Uint8Array(16)));
      localStorage.setItem(storageKey, JSON.stringify({ salt, hash: await digest(passcode, salt) }));
      unlock();
      return;
    }
    const saved = readSavedPasscode();
    if (!saved || await digest(passcode, saved.salt) !== saved.hash) {
      message.textContent = 'That passcode is incorrect. Try again.';
      passInput.value = '';
      passInput.focus();
      return;
    }
    unlock();
  });

  return {
    initialize() {
      return new Promise(resolve => {
        resolveReady = resolve;
        show(readSavedPasscode() ? 'unlock' : 'setup');
      });
    },
    lock() {
      if (!readSavedPasscode()) { show('setup'); return; }
      show('unlock');
    }
  };
})();
