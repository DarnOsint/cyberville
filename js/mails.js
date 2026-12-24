(() => {
  'use strict';

  const SETTINGS_KEY = 'cv_mails_settings_v1';
  const API_BASE = '/api/mails';
  const SETTING_FIELDS = ['fromName', 'fromEmail', 'replyTo', 'postalAddress'];
  let defaults = {
    fromName: 'Temi from Cyberville',
    fromEmail: 'temi@cyberville.tech',
    replyTo: 'enquires@cyberville.tech',
    postalAddress: 'Cyberville · Lagos, Nigeria · Juba · South Sudan',
    batchSize: 70,
    allowedDomain: 'cyberville.tech',
    defaultTemplate: 'security',
    templates: [],
  };
  let settings = { ...defaults };
  let contacts = [];
  let overviewData = null;
  let sendInFlight = false;
  let toastTimer = null;

  const byId = (id) => document.getElementById(id);

  function make(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function setMsg(id, text, kind) {
    const element = byId(id);
    element.textContent = text || '';
    element.className = `form-msg${kind ? ` is-${kind}` : ''}`;
  }

  function toast(message, kind = 'ok') {
    const element = byId('toast');
    element.textContent = message;
    element.className = `toast${kind === 'error' ? ' is-error' : ''}`;
    element.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      element.hidden = true;
    }, 4500);
  }

  function today() {
    const now = new Date();
    const offset = now.getTimezoneOffset();
    return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
  }

  function shortBatch(name) {
    return String(name || '').replace('Cyberville Security Briefing · ', '') || 'batch';
  }

  function formatDate(value) {
    if (!value) return '—';
    const date = new Date(String(value).replace(' ', 'T'));
    if (Number.isNaN(date.getTime())) return String(value);
    return date.toLocaleString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  async function api(action, { method = 'GET', body } = {}) {
    const init = { method, credentials: 'same-origin', headers: {} };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    let response;
    try {
      response = await fetch(`${API_BASE}?action=${encodeURIComponent(action)}`, init);
    } catch {
      throw new Error('Network error. Check your connection and try again.');
    }
    let data = {};
    try {
      data = await response.json();
    } catch {
      data = {};
    }
    if (!response.ok) {
      if (response.status === 401 && action !== 'login') {
        showLogin('Your session ended. Enter your PIN to continue.');
      }
      throw new Error(data.error || `Request failed (${response.status})`);
    }
    return data;
  }

  function applyDefaults(config) {
    if (!config) return;
    defaults = {
      ...defaults,
      fromName: config.fromName || defaults.fromName,
      fromEmail: config.fromEmail || defaults.fromEmail,
      replyTo: config.replyTo || defaults.replyTo,
      postalAddress: config.postalAddress || defaults.postalAddress,
      batchSize: Number(config.batchSize) || defaults.batchSize,
      allowedDomain: config.allowedDomain || defaults.allowedDomain,
      defaultTemplate: config.defaultTemplate || defaults.defaultTemplate,
      templates: Array.isArray(config.templates) && config.templates.length ? config.templates : defaults.templates,
    };
  }

  function loadSettings() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') || {};
    } catch {
      saved = {};
    }
    settings = { ...defaults };
    for (const key of SETTING_FIELDS) {
      if (typeof saved[key] === 'string' && saved[key].trim()) settings[key] = saved[key];
    }
  }

  function settingsPayload() {
    return {
      fromName: settings.fromName,
      fromEmail: settings.fromEmail,
      replyTo: settings.replyTo,
      postalAddress: settings.postalAddress,
    };
  }

  function templateById(id) {
    return defaults.templates.find((template) => template.id === id) || defaults.templates[0] || null;
  }

  function renderTemplateOptions() {
    for (const id of ['quickTemplate', 'testTemplate', 'batchTemplate']) {
      const select = byId(id);
      if (!select) continue;
      const previous = select.value;
      select.replaceChildren();
      for (const template of defaults.templates) {
        const option = document.createElement('option');
        option.value = template.id;
        option.textContent = template.name;
        option.title = template.description || '';
        select.appendChild(option);
      }
      const preferred = previous || defaults.defaultTemplate;
      if (defaults.templates.some((template) => template.id === preferred)) select.value = preferred;
    }
    renderTemplateHint();
  }

  function renderTemplateHint() {
    const select = byId('quickTemplate');
    const hint = byId('quickTemplateHint');
    if (!select || !hint) return;
    const template = templateById(select.value);
    hint.textContent = template ? `${template.description} Subject: “${template.subject}”` : '';
  }

  function renderSettingsForm() {
    byId('setFromName').value = settings.fromName || '';
    byId('setFromEmail').value = settings.fromEmail || '';
    byId('setReplyTo').value = settings.replyTo || '';
    byId('setPostal').value = settings.postalAddress || '';
    byId('allowedDomainLabel').textContent = defaults.allowedDomain || 'cyberville.tech';
    byId('settingsBatchSize').textContent = defaults.batchSize || 70;
    byId('batchSizeLabel').textContent = defaults.batchSize || 70;
    renderPreview();
  }

  function renderPreview() {
    const sender = `${settings.fromName} <${settings.fromEmail}>`;
    byId('previewFrom').textContent = sender;
    byId('previewReplyTo').textContent = settings.replyTo;
    byId('previewPostal').textContent = settings.postalAddress;
    const quickSender = byId('quickSender');
    if (quickSender) quickSender.textContent = sender;
  }

  function showLogin(message = '') {
    byId('loginView').hidden = false;
    byId('appView').hidden = true;
    byId('logoutBtn').hidden = true;
    byId('loginError').textContent = message;
    setTimeout(() => {
      const pin = byId('pin');
      if (pin && !byId('loginView').hidden) pin.focus();
    }, 30);
  }

  function renderAddBasis() {
    const ownClient = byId('addBasis').value !== 'opt_in';
    byId('addClientBlock').hidden = !ownClient;
    byId('addConsentFields').hidden = ownClient;
    byId('addClientConfirm').disabled = !ownClient;
    byId('addConfirm').disabled = ownClient;
    whereIfHiddenClear(ownClient);
    for (const id of ['addSource', 'addDate', 'addEvidence']) {
      byId(id).disabled = ownClient;
      byId(id).required = !ownClient;
    }
    byId('addConfirm').required = !ownClient;
    byId('addCompany').required = !ownClient;
    byId('addCompanyHint').textContent = ownClient ? 'optional' : 'required';
    byId('addBasisHint').textContent = ownClient
      ? 'No consent form needed. We record “WhatsApp — client shared email” and “WhatsApp chat history with client (owner confirmed)”.'
      : 'Record where this person opted in. Source, date and evidence are required.';
  }

  function whereIfHiddenClear(ownClient) {
    if (ownClient) {
      byId('addConfirm').checked = false;
      for (const id of ['addSource', 'addDate', 'addEvidence']) byId(id).value = '';
    } else {
      byId('addClientConfirm').checked = false;
    }
    if (!byId('addDate').value) byId('addDate').value = today();
  }

  function renderImportMode() {
    const ownClient = byId('importMode').value !== 'consent';
    byId('ownAttestBlock').hidden = !ownClient;
    byId('ownAttest').disabled = !ownClient;
    byId('ownImportNotice').hidden = !ownClient;
    byId('consentImportNotice').hidden = ownClient;
    if (!ownClient) byId('ownAttest').checked = false;
    byId('importModeHint').textContent = ownClient
      ? 'For your own clients who shared their email with you on WhatsApp or in chat. Email is the only required column.'
      : 'For newsletter or briefing subscribers with a stored opt-in record. Source, date and evidence are required for every row.';
    byId('csvFileHint').textContent = ownClient
      ? 'Columns: email, first_name, company_name. A plain list of emails (one per line) also works. Up to 500 rows.'
      : 'Columns: email, first_name, company_name, consent_status, consent_source, consent_date, consent_evidence, unsubscribed_at. Up to 500 rows.';
    byId('importBtn').textContent = ownClient ? 'Import my clients' : 'Import CSV';
    byId('templateBtn').textContent = ownClient ? 'Download client template' : 'Download consent template';
  }

  function showApp() {
    byId('loginView').hidden = true;
    byId('appView').hidden = false;
    byId('logoutBtn').hidden = false;
    byId('addDate').value = today();
    renderAddBasis();
    renderImportMode();
    renderTemplateOptions();
    renderSettingsForm();
    refreshAll();
  }

  async function loadOverview() {
    try {
      overviewData = await api('overview');
      renderOverview();
    } catch (err) {
      if (err.message !== 'Not authenticated') toast(err.message, 'error');
    }
  }

  async function loadContacts() {
    try {
      const data = await api('contacts');
      contacts = data.contacts || [];
      renderContacts();
    } catch (err) {
      if (err.message !== 'Not authenticated') toast(err.message, 'error');
    }
  }

  async function refreshAll() {
    try {
      const [overview, contactData] = await Promise.all([api('overview'), api('contacts')]);
      overviewData = overview;
      contacts = contactData.contacts || [];
      renderOverview();
      renderContacts();
    } catch (err) {
      if (err.message !== 'Not authenticated') toast(err.message, 'error');
    }
  }

  function renderOverview() {
    if (!overviewData) return;
    const totals = overviewData.totals || {};
    byId('statTotal').textContent = totals.total ?? 0;
    byId('statSubscribed').textContent = totals.subscribed ?? 0;
    byId('statUnsubscribed').textContent = totals.unsubscribed ?? 0;
    byId('statPending').textContent = totals.pendingRecipients ?? 0;
    byId('batchSizeLabel').textContent = totals.batchSize || defaults.batchSize;
    byId('settingsBatchSize').textContent = totals.batchSize || defaults.batchSize;
    const batchCountNotice = byId('batchCountNotice');
    if (batchCountNotice) batchCountNotice.textContent = totals.batchSize || defaults.batchSize;

    const next = overviewData.nextBatch;
    if (next) {
      byId('nextBatchName').textContent = shortBatch(next.name);
      const noun = next.active === 1 ? 'recipient' : 'recipients';
      byId('nextBatchMeta').textContent = `${next.active} ${noun} ready to send${next.status === 'draft' ? ' · previous attempt needs retry' : ''}`;
    } else {
      byId('nextBatchName').textContent = 'Nothing queued';
      byId('nextBatchMeta').textContent = totals.pendingRecipients
        ? 'Pending recipients are unsubscribed and will be skipped.'
        : 'Add recipients to prepare the next batch.';
    }
    updateSendButton();
    renderHistory();
  }

  function updateSendButton() {
    const button = byId('sendBatchBtn');
    const canSend = Boolean(overviewData?.nextBatch) && byId('sendConfirm').checked && !sendInFlight;
    button.disabled = !canSend;
    button.textContent = sendInFlight ? 'Sending…' : 'Send next batch';
  }

  function statusBadge(status) {
    const normalized = String(status || 'pending').toLowerCase();
    const map = {
      sent: ['badge-ok', 'Sent'],
      queued: ['badge-info', 'Queued'],
      scheduled: ['badge-info', 'Scheduled'],
      draft: ['badge-warn', 'Draft'],
      pending: ['badge-muted', 'Pending'],
      canceled: ['badge-danger', 'Canceled'],
      cancelled: ['badge-danger', 'Canceled'],
      failed: ['badge-danger', 'Failed'],
    };
    const [className, label] = map[normalized] || ['badge-muted', normalized];
    return make('span', `badge ${className}`, label);
  }

  function renderContacts() {
    const tbody = byId('contactsBody');
    tbody.replaceChildren();
    const subscribed = contacts.filter((contact) => !contact.unsubscribed).length;
    const unsubscribed = contacts.length - subscribed;
    byId('contactsCount').textContent = contacts.length
      ? `${contacts.length} total · ${subscribed} subscribed · ${unsubscribed} unsubscribed`
      : 'No recipients yet. Add a client or import a list above.';

    const query = byId('contactSearch').value.trim().toLowerCase();
    const filtered = contacts.filter((contact) => {
      if (!query) return true;
      return [
        contact.first_name,
        contact.email,
        contact.company_name,
        contact.consent_source,
        contact.consent_date,
        contact.consent_evidence,
      ]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });

    if (filtered.length === 0) {
      const row = make('tr');
      const cell = make('td', 'empty-cell', contacts.length ? 'No recipients match your search.' : 'No recipients yet. Add one above or import your client list.');
      cell.colSpan = 5;
      row.appendChild(cell);
      tbody.appendChild(row);
      return;
    }

    for (const contact of filtered) {
      const row = make('tr');

      const recipientCell = make('td');
      const person = make('div', 'person');
      person.appendChild(make('strong', '', contact.first_name || '—'));
      person.appendChild(make('span', '', contact.email));
      recipientCell.appendChild(person);
      row.appendChild(recipientCell);

      const companyCell = make('td', '', contact.company_name || '—');
      row.appendChild(companyCell);

      const consentCell = make('td');
      const record = make('div', 'consent-record');
      const clientContact = contact.consent_status === 'whatsapp_contact';
      record.appendChild(make('strong', '', contact.consent_source || 'No consent source'));
      const detailText = clientContact
        ? contact.consent_evidence || 'WhatsApp chat history with client'
        : `${contact.consent_date || 'No date'} · ${contact.consent_evidence || 'No evidence'}`;
      const detail = make('span', '', detailText);
      detail.title = detail.textContent;
      record.appendChild(detail);
      consentCell.appendChild(record);
      row.appendChild(consentCell);

      const statusCell = make('td');
      statusCell.appendChild(
        make(
          'span',
          `badge ${contact.unsubscribed ? 'badge-muted' : 'badge-ok'}`,
          contact.unsubscribed ? 'Unsubscribed' : 'Subscribed',
        ),
      );
      row.appendChild(statusCell);

      const actionCell = make('td');
      if (!contact.unsubscribed) {
        const button = make('button', 'unsubscribe-btn', 'Unsubscribe');
        button.type = 'button';
        button.addEventListener('click', async () => {
          if (!window.confirm(`Mark ${contact.email} as unsubscribed? They will not receive future broadcasts.`)) return;
          button.disabled = true;
          button.textContent = 'Updating…';
          try {
            await api('unsubscribe', { method: 'POST', body: { email: contact.email } });
            toast(`${contact.email} is now unsubscribed.`);
            await Promise.all([loadContacts(), loadOverview()]);
          } catch (err) {
            toast(err.message, 'error');
            button.disabled = false;
            button.textContent = 'Unsubscribe';
          }
        });
        actionCell.appendChild(button);
      }
      row.appendChild(actionCell);
      tbody.appendChild(row);
    }
  }

  function renderHistory() {
    const tbody = byId('historyBody');
    tbody.replaceChildren();
    const broadcasts = overviewData?.recentBroadcasts || [];
    if (broadcasts.length === 0) {
      const row = make('tr');
      const cell = make('td', 'empty-cell', 'No broadcasts yet. Send a batch from the Send tab.');
      cell.colSpan = 5;
      row.appendChild(cell);
      tbody.appendChild(row);
      return;
    }
    const batchBySegment = new Map((overviewData?.batches || []).map((batch) => [batch.id, batch]));
    for (const broadcast of broadcasts) {
      const row = make('tr');
      const batch = batchBySegment.get(broadcast.segmentId);
      const nameCell = make('td');
      const person = make('div', 'person');
      person.appendChild(make('strong', '', shortBatch(batch?.name || broadcast.name)));
      if (batch) person.appendChild(make('span', '', `${batch.count} recipient${batch.count === 1 ? '' : 's'}`));
      nameCell.appendChild(person);
      row.appendChild(nameCell);

      const statusCell = make('td');
      statusCell.appendChild(statusBadge(broadcast.status));
      row.appendChild(statusCell);

      row.appendChild(make('td', '', formatDate(broadcast.createdAt)));
      row.appendChild(make('td', '', formatDate(broadcast.scheduledAt)));
      row.appendChild(make('td', '', formatDate(broadcast.sentAt)));
      tbody.appendChild(row);
    }
  }

  function renderImportErrors(errors) {
    const box = byId('importErrors');
    box.replaceChildren();
    if (!errors || errors.length === 0) {
      box.hidden = true;
      return;
    }
    const heading = make('p');
    const strong = make('strong', '', `Issues (${errors.length})`);
    heading.appendChild(strong);
    box.appendChild(heading);
    for (const issue of errors) {
      box.appendChild(make('p', '', `Row ${issue.row}${issue.email ? ` · ${issue.email}` : ''} — ${issue.reason}`));
    }
    box.hidden = false;
  }

  function setCsvFile(file) {
    if (!file) return;
    byId('csvFile').files = (() => {
      try {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        return transfer.files;
      } catch {
        return byId('csvFile').files;
      }
    })();
    byId('csvFileName').textContent = file.name;
    byId('importErrors').hidden = true;
    setMsg('importMsg', '');
  }

  function switchTab(name) {
    document.querySelectorAll('.tab').forEach((tab) => {
      const active = tab.dataset.tab === name;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.hidden = panel.id !== `panel-${name}`;
    });
    if ((name === 'history' || name === 'send') && overviewData) loadOverview();
  }

  async function init() {
    byId('addDate').value = today();
    try {
      const session = await api('session');
      if (session.authenticated) {
        applyDefaults(session.config);
        loadSettings();
        showApp();
      } else {
        showLogin();
      }
    } catch (err) {
      showLogin(err.message);
    }
  }

  byId('loginForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const pinInput = byId('pin');
    const button = byId('loginBtn');
    const error = byId('loginError');
    error.textContent = '';
    if (!pinInput.value.trim()) {
      error.textContent = 'Enter your PIN.';
      return;
    }
    button.disabled = true;
    button.textContent = 'Unlocking…';
    try {
      await api('login', { method: 'POST', body: { pin: pinInput.value } });
      pinInput.value = '';
      const session = await api('session');
      applyDefaults(session.config);
      loadSettings();
      showApp();
    } catch (err) {
      error.textContent = err.message;
      pinInput.select();
    } finally {
      button.disabled = false;
      button.textContent = 'Unlock';
    }
  });

  byId('logoutBtn').addEventListener('click', async () => {
    try {
      await api('logout', { method: 'POST', body: {} });
    } catch {
      // Lock the interface even if the request failed.
    }
    overviewData = null;
    contacts = [];
    showLogin();
  });

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  document.querySelectorAll('[data-goto]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      switchTab(link.dataset.goto);
    });
  });

  byId('addBasis').addEventListener('change', renderAddBasis);

  byId('addContactForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = byId('addContactBtn');
    const ownClient = byId('addBasis').value !== 'opt_in';
    if (ownClient && !byId('addClientConfirm').checked) {
      setMsg('addContactMsg', 'Confirm this client shared their email with you on WhatsApp or in chat.', 'error');
      return;
    }
    if (!ownClient && !byId('addConfirm').checked) {
      setMsg('addContactMsg', 'Confirm the recipient explicitly opted in.', 'error');
      return;
    }
    button.disabled = true;
    button.textContent = 'Adding…';
    try {
      const payload = ownClient
        ? {
            mode: 'whatsapp',
            attestation: true,
            first_name: byId('addFirstName').value,
            company_name: byId('addCompany').value,
            email: byId('addEmail').value,
          }
        : {
            first_name: byId('addFirstName').value,
            company_name: byId('addCompany').value,
            email: byId('addEmail').value,
            consent_status: 'opt_in',
            consent_source: byId('addSource').value,
            consent_date: byId('addDate').value,
            consent_evidence: byId('addEvidence').value,
          };
      const result = await api('add-contact', { method: 'POST', body: payload });
      setMsg('addContactMsg', `Added ${result.contact} to ${shortBatch(result.batch.name)}.`, 'ok');
      toast(`${result.contact} added to the audience.`);
      byId('addContactForm').reset();
      byId('addDate').value = today();
      renderAddBasis();
      await Promise.all([loadContacts(), loadOverview()]);
    } catch (err) {
      setMsg('addContactMsg', err.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Add recipient';
    }
  });

  byId('csvFile').addEventListener('change', () => {
    setCsvFile(byId('csvFile').files[0] || null);
  });

  const fileDrop = document.querySelector('.file-drop');
  if (fileDrop) {
    ['dragenter', 'dragover'].forEach((eventName) => {
      fileDrop.addEventListener(eventName, (event) => {
        event.preventDefault();
        fileDrop.classList.add('is-drag');
      });
    });
    ['dragleave', 'drop'].forEach((eventName) => {
      fileDrop.addEventListener(eventName, (event) => {
        event.preventDefault();
        fileDrop.classList.remove('is-drag');
      });
    });
    fileDrop.addEventListener('drop', (event) => {
      const file = event.dataTransfer?.files?.[0];
      if (file) setCsvFile(file);
    });
  }

  byId('importMode').addEventListener('change', () => {
    renderImportMode();
    setMsg('importMsg', '');
    renderImportErrors([]);
  });

  byId('importBtn').addEventListener('click', async () => {
    const file = byId('csvFile').files[0];
    if (!file) {
      setMsg('importMsg', 'Choose a CSV file first.', 'error');
      return;
    }
    const ownClient = byId('importMode').value !== 'consent';
    if (ownClient && !byId('ownAttest').checked) {
      setMsg('importMsg', 'Tick the box confirming these are your own clients who shared their email with you.', 'error');
      return;
    }
    const button = byId('importBtn');
    const label = button.textContent;
    button.disabled = true;
    button.textContent = 'Importing…';
    setMsg(
      'importMsg',
      ownClient ? 'Adding your clients to the next batch…' : 'Checking consent records and adding recipients…',
    );
    renderImportErrors([]);
    try {
      const text = await file.text();
      const result = await api('import-contacts', {
        method: 'POST',
        body: ownClient ? { csv: text, mode: 'whatsapp', attestation: true } : { csv: text, mode: 'consent' },
      });
      const summary = `Processed ${result.totalRows} row${result.totalRows === 1 ? '' : 's'}: ${result.accepted} added, ${result.skipped} skipped, ${result.rejected} rejected.`;
      setMsg('importMsg', summary, result.accepted > 0 ? 'ok' : 'error');
      renderImportErrors(result.errors || []);
      if (result.accepted > 0) toast(`${result.accepted} recipient${result.accepted === 1 ? '' : 's'} added.`);
      await Promise.all([loadContacts(), loadOverview()]);
    } catch (err) {
      setMsg('importMsg', err.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });

  byId('templateBtn').addEventListener('click', () => {
    const ownClient = byId('importMode').value !== 'consent';
    const headers = ownClient
      ? ['email', 'first_name', 'company_name']
      : ['email', 'first_name', 'company_name', 'consent_status', 'consent_source', 'consent_date', 'consent_evidence', 'unsubscribed_at'];
    const blob = new Blob([`${headers.join(',')}\n`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = ownClient ? 'cyberville-client-list-template.csv' : 'cyberville-consent-register-template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  byId('contactSearch').addEventListener('input', renderContacts);
  byId('refreshContactsBtn').addEventListener('click', () => {
    loadContacts();
    loadOverview();
  });

  byId('sendConfirm').addEventListener('change', updateSendButton);

  byId('sendBatchBtn').addEventListener('click', async () => {
    if (!overviewData?.nextBatch || !byId('sendConfirm').checked || sendInFlight) return;
    const next = overviewData.nextBatch;
    const scheduleInput = byId('scheduleAt').value;
    let scheduledAt = null;
    if (scheduleInput) {
      const date = new Date(scheduleInput);
      if (Number.isNaN(date.getTime())) {
        setMsg('sendMsg', 'Enter a valid schedule date and time.', 'error');
        return;
      }
      scheduledAt = date.toISOString();
    }
    const noun = next.active === 1 ? 'recipient' : 'recipients';
    const when = scheduledAt ? `scheduled for ${formatDate(scheduledAt)}` : 'sent now';
    if (!window.confirm(`Send ${shortBatch(next.name)} to ${next.active} ${noun} (${when})?`)) return;

    sendInFlight = true;
    updateSendButton();
    setMsg('sendMsg', 'Preparing the broadcast…');
    try {
      const result = await api('send-batch', {
        method: 'POST',
        body: { ...settingsPayload(), template: byId('batchTemplate').value, confirmSend: true, scheduledAt },
      });
      const message = result.scheduledAt
        ? `Scheduled ${shortBatch(result.batch)} for ${result.recipients} ${noun}.`
        : `Queued ${shortBatch(result.batch)} for ${result.recipients} ${noun}.`;
      setMsg('sendMsg', `${message} Resend ID: ${result.broadcastId || '—'}`, 'ok');
      toast(message);
      byId('sendConfirm').checked = false;
      byId('scheduleAt').value = '';
      await Promise.all([loadOverview(), loadContacts()]);
    } catch (err) {
      setMsg('sendMsg', err.message, 'error');
      toast(err.message, 'error');
    } finally {
      sendInFlight = false;
      updateSendButton();
    }
  });

  byId('quickTemplate').addEventListener('change', renderTemplateHint);

  byId('quickSendForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = byId('quickSendBtn');
    const email = byId('quickEmail').value.trim();
    if (!email) return;
    const templateSelect = byId('quickTemplate');
    const template = templateById(templateSelect.value);
    button.disabled = true;
    button.textContent = 'Sending…';
    setMsg('quickSendMsg', 'Sending…');
    try {
      const result = await api('send-single', {
        method: 'POST',
        body: {
          ...settingsPayload(),
          template: templateSelect.value,
          email,
          first_name: byId('quickFirstName').value.trim(),
          company_name: byId('quickCompany').value.trim(),
        },
      });
      setMsg(
        'quickSendMsg',
        `Sent “${template?.name || 'email'}” to ${result.to}${result.id ? ` · Resend ID: ${result.id}` : ''}`,
        'ok',
      );
      toast(`Email sent to ${result.to}.`);
      byId('quickEmail').value = '';
      byId('quickFirstName').value = '';
      byId('quickCompany').value = '';
      byId('quickEmail').focus();
      await Promise.all([loadOverview(), loadContacts()]);
    } catch (err) {
      setMsg('quickSendMsg', err.message, 'error');
      toast(err.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Send email';
    }
  });

  byId('testForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = byId('testBtn');
    button.disabled = true;
    button.textContent = 'Sending test…';
    setMsg('testMsg', 'Sending preview…');
    try {
      const result = await api('test-email', {
        method: 'POST',
        body: { ...settingsPayload(), template: byId('testTemplate').value, to: byId('testEmail').value },
      });
      setMsg('testMsg', `Test sent to ${result.to}${result.id ? ` · Resend ID: ${result.id}` : ''}`, 'ok');
      toast('Test email sent.');
    } catch (err) {
      setMsg('testMsg', err.message, 'error');
    } finally {
      button.disabled = false;
      button.textContent = 'Send test';
    }
  });

  byId('settingsForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const next = {
      fromName: byId('setFromName').value.trim(),
      fromEmail: byId('setFromEmail').value.trim(),
      replyTo: byId('setReplyTo').value.trim(),
      postalAddress: byId('setPostal').value.trim(),
    };
    if (Object.values(next).some((value) => !value)) {
      setMsg('settingsMsg', 'Fill in every field.', 'error');
      return;
    }
    settings = { ...settings, ...next };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settingsPayload()));
    } catch {
      setMsg('settingsMsg', 'Settings updated for this session, but the browser could not save them.', 'error');
      renderPreview();
      return;
    }
    renderPreview();
    setMsg('settingsMsg', 'Saved in this browser.', 'ok');
    toast('Sender settings saved.');
  });

  byId('resetSettingsBtn').addEventListener('click', () => {
    try {
      localStorage.removeItem(SETTINGS_KEY);
    } catch {
      // Ignore storage failures.
    }
    settings = { ...defaults };
    renderSettingsForm();
    setMsg('settingsMsg', 'Reset to server defaults.', 'ok');
  });

  byId('refreshHistoryBtn').addEventListener('click', loadOverview);

  init();
})();
