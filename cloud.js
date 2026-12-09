window.Cloud = (() => {
  const storageKeys = ['mintbill-next', 'mintbill-shop', 'mintbill-bills', 'mintbill-products', 'mintbill-purchases'];
  let client = null, ownerId = null, applyingRemote = false, writeTimer = null;
  const config = window.USM_SUPABASE_CONFIG || {};
  const configured = /^https:\/\/.+\.supabase\.co$/.test(config.url || '') &&
    typeof config.publishableKey === 'string' && (config.publishableKey.startsWith('sb_publishable_') || config.publishableKey.startsWith('eyJ'));

  function setStatus(label, state) {
    const badge = document.querySelector('#cloudStatus');
    if (badge) { badge.textContent = label; badge.className = `cloud-status ${state}`; badge.title = label; }
    const message = document.querySelector('#storageMessage');
    if (message) message.textContent = state === 'connected' ? 'Bills sync across signed-in devices' : state === 'error' ? 'Cloud setup needs attention' : 'Saved on this device';
  }
  function localSnapshot() {
    const result = {};
    storageKeys.forEach(key => {
      const value = localStorage.getItem(key);
      if (value !== null) { try { result[key] = JSON.parse(value); } catch { result[key] = value; } }
    });
    return result;
  }
  function mergeInitialData(remote, local) {
    const merged = { ...local, ...remote };
    const bills = new Map();
    [...(remote['mintbill-bills'] || []), ...(local['mintbill-bills'] || [])].forEach(bill => {
      const key = bill.id || `${bill.invoice}:${bill.createdAt || bill.date || ''}`;
      if (!bills.has(key)) bills.set(key, bill);
    });
    if (bills.size) merged['mintbill-bills'] = [...bills.values()].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const products = new Map();
    [...(remote['mintbill-products'] || []), ...(local['mintbill-products'] || [])].forEach(product => {
      const key = product.id || product.name.toLowerCase();
      if (!products.has(key)) products.set(key, product);
    });
    if (products.size) merged['mintbill-products'] = [...products.values()];
    merged['mintbill-next'] = String(Math.max(Number(remote['mintbill-next'] || 1), Number(local['mintbill-next'] || 1)));
    return merged;
  }
  function applySnapshot(snapshot) {
    applyingRemote = true;
    try {
      storageKeys.forEach(key => {
        if (Object.prototype.hasOwnProperty.call(snapshot, key)) {
          const value = snapshot[key]; localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
        } else localStorage.removeItem(key);
      });
    } finally { applyingRemote = false; }
    window.dispatchEvent(new CustomEvent('cloud-data-updated'));
  }
  async function saveSnapshot() {
    if (!client || !ownerId || applyingRemote) return;
    const { error } = await client.from('store_data').upsert({ owner_id: ownerId, payload: localSnapshot(), updated_at: new Date().toISOString() }, { onConflict: 'owner_id' });
    if (error) { setStatus('Cloud sync error', 'error'); console.error('Supabase save failed:', error.message); return false; }
    setStatus('Cloud connected', 'connected');
    return true;
  }
  function scheduleSave() { if (client && ownerId && !applyingRemote) { clearTimeout(writeTimer); writeTimer = setTimeout(saveSnapshot, 350); } }
  function watchLocalStorage() {
    const originalSetItem = Storage.prototype.setItem, originalRemoveItem = Storage.prototype.removeItem;
    Storage.prototype.setItem = function(key, value) { originalSetItem.call(this, key, value); if (this === localStorage && storageKeys.includes(key)) scheduleSave(); };
    Storage.prototype.removeItem = function(key) { originalRemoveItem.call(this, key); if (this === localStorage && storageKeys.includes(key)) scheduleSave(); };
  }
  function waitForAuthentication() {
    const gate = document.querySelector('#authGate'), form = document.querySelector('#authForm');
    const email = document.querySelector('#authEmail'), password = document.querySelector('#authPassword');
    const message = document.querySelector('#authMessage');
    gate.classList.remove('hidden');
    return new Promise(resolve => {
      form.addEventListener('submit', async event => {
        event.preventDefault(); message.textContent = 'Signing in…';
        const { data, error } = await client.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
        if (error) { message.textContent = error.message; return; }
        gate.classList.add('hidden'); resolve(data.session);
      });
      document.querySelector('#signUpBtn').addEventListener('click', async () => {
        if (!form.reportValidity()) return;
        message.textContent = 'Creating account…';
        const { data, error } = await client.auth.signUp({ email: email.value.trim(), password: password.value });
        if (error) { message.textContent = error.message; return; }
        if (data.session) { gate.classList.add('hidden'); resolve(data.session); }
        else message.textContent = 'Check your email to confirm the account, then sign in here.';
      });
    });
  }
  function loadSupabaseLibrary() {
    if (window.supabase?.createClient) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/@supabase/supabase-js@2';
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load the Supabase browser library.'));
      document.head.append(script);
    });
  }
  async function initialize() {
    if (!configured) { setStatus('Local only', 'local'); return { connected: false }; }
    try {
      await loadSupabaseLibrary();
      client = window.supabase.createClient(config.url, config.publishableKey);
      setStatus('Connecting…', 'connecting');
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      const session = sessionData.session || await waitForAuthentication(); ownerId = session.user.id;
      const local = localSnapshot();
      const { data: row, error } = await client.from('store_data').select('payload').eq('owner_id', ownerId).maybeSingle();
      if (error) throw error;
      if (row) {
        const merged = mergeInitialData(row.payload || {}, local); applySnapshot(merged);
        if (JSON.stringify(merged) !== JSON.stringify(row.payload || {}) && !await saveSnapshot()) throw new Error('Cloud data could not be updated. Check the table policies.');
      } else {
        const initial = { 'mintbill-next': '1', ...local }; applySnapshot(initial);
        if (!await saveSnapshot()) throw new Error('Cloud data could not be saved. Check the table policies.');
      }
      watchLocalStorage();
      client.channel(`store-data-${ownerId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'store_data', filter: `owner_id=eq.${ownerId}` }, event => {
        if (event.new?.payload) applySnapshot(event.new.payload);
      }).subscribe(status => { if (status === 'SUBSCRIBED') setStatus('Cloud connected', 'connected'); });
      setStatus('Cloud connected', 'connected');
      return { connected: true };
    } catch (error) {
      setStatus('Cloud setup error', 'error');
      const badge = document.querySelector('#cloudStatus');
      if (badge) badge.title = error.message || 'Check your Supabase configuration and schema.';
      console.error('Supabase connection failed:', error);
      return { connected: false, error };
    }
  }
  return { initialize };
})();
