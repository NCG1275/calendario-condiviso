const CONFIG = {
  APPS_SCRIPT_API_URL: 'https://script.google.com/macros/s/AKfycbyOEuEFx70o0NRx4Caseht8gUNdMOHDYvYUbCdcaJBQEaREslUrfa5eV7GTXkDRvQcIUw/exec',
  GOOGLE_CLIENT_ID: '879487248442-q41p31thu716ffu9qctje1pm1pdn2ulo.apps.googleusercontent.com',
  DEVICE_SESSION_STORAGE_KEY: 'planner-turni-device-session-v1',
  CREDENTIAL_STALE_MS: 50 * 60 * 1000,
  CREDENTIAL_RETRY_MS: 5 * 60 * 1000,
  JSONP_TIMEOUT_MS: 20000,
};

const REQUEST_OPTIONS = [
  { value: 'FERIE', label: 'FERIE' },
  { value: 'L.104', label: 'L.104 : Legge 104' },
  { value: 'EMO', label: 'EMO : Emodinamica' },
  { value: 'Isili', label: 'Isili' },
  { value: 'ELI', label: 'ELI : Elisoccorso' },
  { value: 'PT', label: 'PT : Part-time' },
  { value: 'RS', label: 'RS : Riposo settimanale' },
  { value: 'CS', label: 'CS : Congedo straordinario' },
  { value: 'CF', label: 'CF : Congedo Familiare' },
  { value: 'AGGPO', label: 'AGGPO : Aggiornamento Professionale Obbligatorio' },
  { value: 'AGGPF', label: 'AGGPF : Aggiornamento Professionale Facoltativo' },
  { value: '8-14 Lib.', label: '8-14 Lib. : Libero in fascia oraria' },
  { value: '14-20 Lib.', label: '14-20 Lib. : Libero in fascia oraria' },
  { value: '8-20 Lib.', label: '8-20 Lib. : Libero in fascia oraria' },
  { value: '20-08 Lib.', label: '20-08 Lib. : Libero in fascia oraria' },
];

const DATE_RANGE_WARNING = 'La data "Al giorno" non può essere antecedente alla data "Dal giorno".';
const DUPLICATE_REQUEST_PREFIX = 'Richiesta non salvata: una richiesta identica è già stata salvata per il giorno ';
const DAY_PREVIEW_LIMIT = 8;
const WEEKDAY_LABELS = ['DOM', 'LUN', 'MAR', 'MER', 'GIO', 'VEN', 'SAB'];
const MONTH_LABELS = ['GEN', 'FEB', 'MAR', 'APR', 'MAG', 'GIU', 'LUG', 'AGO', 'SET', 'OTT', 'NOV', 'DIC'];

const state = {
  idToken: '',
  deviceSessionToken: '',
  user: null,
  events: [],
  visibleMonth: startOfMonth(new Date()),
  isAuthenticated: false,
  inactivityTimer: null,
  credentialIssuedAt: 0,
  credentialRefreshRequestedAt: 0,
  modalOriginalPayload: null,
};

const els = {
  signin: document.getElementById('signin'),
  status: document.getElementById('status'),
  appStatus: document.getElementById('appStatus'),
  welcomeScreen: document.getElementById('welcomeScreen'),
  appScreen: document.getElementById('appScreen'),
  sectionMenu: document.getElementById('sectionMenu'),
  requestsView: document.getElementById('requestsView'),
  requestsButton: document.getElementById('requestsButton'),
  backToMenuButton: document.getElementById('backToMenuButton'),
  logoutButton: document.getElementById('logoutButton'),
  userCard: document.getElementById('userCard'),
  userPicture: document.getElementById('userPicture'),
  userName: document.getElementById('userName'),
  monthGrid: document.getElementById('monthGrid'),
  calendarTitle: document.getElementById('calendarTitle'),
  requestModal: document.getElementById('requestModal'),
  operationModal: document.getElementById('operationModal'),
  operationTitle: document.getElementById('operationTitle'),
  operationMessage: document.getElementById('operationMessage'),
  modalTitle: document.getElementById('modalTitle'),
  modalEyebrow: document.getElementById('modalEyebrow'),
  modalMeta: document.getElementById('modalMeta'),
  modalTimestamps: document.getElementById('modalTimestamps'),
  modalStatus: document.getElementById('modalStatus'),
  openCreateModalButton: document.getElementById('openCreateModalButton'),
  personalShiftsButton: document.getElementById('personalShiftsButton'),
  groupShiftsButton: document.getElementById('groupShiftsButton'),
  personalShiftsPanel: document.getElementById('personalShiftsPanel'),
  personalShiftsFrame: document.getElementById('personalShiftsFrame'),
  closePersonalShiftsButton: document.getElementById('closePersonalShiftsButton'),
  closeModalButton: document.getElementById('closeModalButton'),
  eventForm: document.getElementById('eventForm'),
  eventId: document.getElementById('eventId'),
  summary: document.getElementById('summary'),
  summaryPickerButton: document.getElementById('summaryPickerButton'),
  summaryPicker: document.getElementById('summaryPicker'),
  summaryPickerOptions: document.getElementById('summaryPickerOptions'),
  summaryPickerClose: document.getElementById('summaryPickerClose'),
  start: document.getElementById('start'),
  end: document.getElementById('end'),
  description: document.getElementById('description'),
  saveButton: document.getElementById('saveButton'),
  deleteButton: document.getElementById('deleteButton'),
  resetButton: document.getElementById('resetButton'),
  prevMonthButton: document.getElementById('prevMonthButton'),
  nextMonthButton: document.getElementById('nextMonthButton'),
};

function setStatus(message, tone) {
  const className = 'status' + (tone ? ' ' + tone : '');
  [els.status, els.appStatus].forEach((element) => {
    if (!element) return;
    element.textContent = message;
    element.className = className + (element === els.appStatus ? ' app-status' : '');
  });
}

function resolveEventElement(target) {
  if (target instanceof Element) return target;
  if (target && target.parentElement instanceof Element) return target.parentElement;
  return null;
}

function setBusy(isBusy) {
  if (isBusy) {
    els.saveButton.disabled = true;
    els.deleteButton.disabled = true;
  } else {
    updateSaveButtonState();
    els.deleteButton.disabled = !els.eventId.value || els.summary.disabled;
  }
  els.openCreateModalButton.disabled = isBusy || !hasAuthentication();
  els.requestsButton.disabled = isBusy || !hasAuthentication();
  els.personalShiftsButton.disabled = isBusy || !hasAuthentication();
  els.groupShiftsButton.disabled = isBusy || !hasAuthentication();
}

function setModalStatus(message) {
  els.modalStatus.textContent = message || '';
  els.modalStatus.classList.toggle('hidden', !message);
}

function setSignedInUi(isSignedIn) {
  els.welcomeScreen.classList.toggle('hidden', isSignedIn);
  els.appScreen.classList.toggle('hidden', !isSignedIn);
  els.logoutButton.classList.toggle('hidden', !isSignedIn);
  els.userCard.classList.toggle('hidden', !isSignedIn);
}

function hasAuthentication() {
  return Boolean(state.deviceSessionToken || state.idToken);
}

function readDeviceSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG.DEVICE_SESSION_STORAGE_KEY) || '{}');
    const expiresAt = Date.parse(saved.expiresAt || '');
    if (!saved.sessionToken || !Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
      localStorage.removeItem(CONFIG.DEVICE_SESSION_STORAGE_KEY);
      return null;
    }
    return saved;
  } catch (error) {
    try {
      localStorage.removeItem(CONFIG.DEVICE_SESSION_STORAGE_KEY);
    } catch (storageError) {
      // Il browser puo disabilitare lo spazio locale in modalita privata.
    }
    return null;
  }
}

function saveDeviceSession(session) {
  localStorage.setItem(CONFIG.DEVICE_SESSION_STORAGE_KEY, JSON.stringify({
    sessionToken: session.sessionToken,
    expiresAt: session.expiresAt,
  }));
}

function clearDeviceSession() {
  try {
    localStorage.removeItem(CONFIG.DEVICE_SESSION_STORAGE_KEY);
  } catch (error) {
    // Lo stato in memoria viene comunque eliminato.
  }
  state.deviceSessionToken = '';
}

function clearInactivityTimer() {
  if (state.inactivityTimer) {
    window.clearTimeout(state.inactivityTimer);
    state.inactivityTimer = null;
  }
}

function armInactivityTimer() {
  clearInactivityTimer();
}

function registerActivity() {
  if (!state.isAuthenticated || !hasAuthentication()) return;
  refreshGoogleCredentialIfNeeded();
  armInactivityTimer();
}

function refreshGoogleCredentialIfNeeded() {
  if (state.deviceSessionToken) return;
  const now = Date.now();
  if (!hasAuthentication() || now - state.credentialIssuedAt < CONFIG.CREDENTIAL_STALE_MS) return;
  if (state.credentialRefreshRequestedAt && now - state.credentialRefreshRequestedAt < CONFIG.CREDENTIAL_RETRY_MS) return;
  state.credentialRefreshRequestedAt = now;
  google.accounts.id.prompt();
}

function renderSummaryPickerOptions() {
  els.summaryPickerOptions.innerHTML = REQUEST_OPTIONS.map((item) => (
    `<button type="button" class="picker-option${item.value === els.summary.value ? ' selected' : ''}" data-value="${escapeHtml(item.value)}">${escapeHtml(item.label)}</button>`
  )).join('');
}

function openSummaryPicker() {
  if (els.summaryPickerButton.disabled) return;
  renderSummaryPickerOptions();
  els.summaryPicker.classList.remove('hidden');
}

function closeSummaryPicker() {
  els.summaryPicker.classList.add('hidden');
}

function setSummaryValue(value) {
  els.summary.value = value;
  syncSummaryPickerButton();
  updateSaveButtonState();
  closeSummaryPicker();
}

function showWelcome() {
  state.isAuthenticated = false;
  clearInactivityTimer();
  setSignedInUi(false);
  closeModal();
}

function showRequests(open) {
  els.sectionMenu.classList.toggle('hidden', open);
  els.requestsView.classList.toggle('hidden', !open);
  window.scrollTo(0, 0);
}

function showApp() {
  if (!state.isAuthenticated) showRequests(false);
  state.isAuthenticated = true;
  setSignedInUi(true);
  armInactivityTimer();
}

function escapeHtml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function getRequestLabel(value) {
  const match = REQUEST_OPTIONS.find((item) => item.value === value);
  return match ? match.label : '';
}

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function eventBelongsToUser(event, user = state.user) {
  if (!event) return false;
  if (event.canEdit === true) return true;
  const ownerEmail = normalizeEmail(event.ownerEmail);
  const userEmail = normalizeEmail(user && user.email);
  return !!ownerEmail && !!userEmail && ownerEmail === userEmail;
}

function syncSummaryPickerButton() {
  const label = getRequestLabel(els.summary.value) || 'Seleziona un tipo';
  els.summaryPickerButton.textContent = label;
  els.summaryPickerButton.classList.toggle('placeholder', !els.summary.value);
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat('it-IT', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parseCalendarDate(value));
}

function normalizeDateTimeValue(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const parsed = parseCalendarDate(raw);
  const time = parsed.getTime();
  return Number.isNaN(time) ? null : time;
}

function formatMonthTitle(date) {
  return new Intl.DateTimeFormat('it-IT', {
    month: 'long',
    year: 'numeric',
  }).format(date);
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function addMonths(date, delta) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1);
}

function sameDay(a, b) {
  return a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();
}

function dayKeyFromDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseCalendarDate(value) {
  const raw = String(value || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const [year, month, day] = raw.split('-').map(Number);
    return new Date(year, month - 1, day);
  }
  return new Date(raw);
}

function eventStartDate(event) {
  return parseCalendarDate(event.start);
}

function eventLastDate(event) {
  const date = parseCalendarDate(event.end);
  date.setDate(date.getDate() - 1);
  return date;
}

function formatMiniEvent(event, segmentType) {
  if (segmentType === 'middle') {
    return '';
  }
  if (segmentType === 'end') {
    return event.summary;
  }
  return event.summary;
}

function toInputDate(value) {
  if (!value) return '';
  const date = parseCalendarDate(value);
  return dayKeyFromDate(date);
}

function toInclusiveEndInputDate(value) {
  if (!value) return '';
  const date = parseCalendarDate(value);
  date.setDate(date.getDate() - 1);
  return dayKeyFromDate(date);
}

function fromInputDateStart(value) {
  return value ? String(value) : '';
}

function fromInputDateEndExclusive(value) {
  if (!value) return '';
  const date = parseCalendarDate(value);
  date.setDate(date.getDate() + 1);
  return dayKeyFromDate(date);
}

function encodePayload(payload) {
  const json = JSON.stringify(payload || {});
  return btoa(unescape(encodeURIComponent(json)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

function jsonpRequest(action, params = {}) {
  if (state.deviceSessionToken && ['bootstrap', 'create', 'update', 'delete'].includes(action)) {
    params = { ...params, idToken: '', sessionToken: state.deviceSessionToken };
  }
  return new Promise((resolve, reject) => {
    const callbackName = '__calendarCb_' + Date.now() + '_' + Math.floor(Math.random() * 10000);
    const script = document.createElement('script');
    const url = new URL(CONFIG.APPS_SCRIPT_API_URL);

    url.searchParams.set('api', '1');
    url.searchParams.set('action', action);
    url.searchParams.set('callback', callbackName);

    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, value);
      }
    });

    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      cleanup();
      reject(new Error('Richiesta scaduta. Verifica la connessione e riprova.'));
    }, CONFIG.JSONP_TIMEOUT_MS);

    window[callbackName] = (response) => {
      settled = true;
      cleanup();
      if (!response || response.ok !== true) {
        if (state.deviceSessionToken && /Sessione dispositivo|non è autorizzato|Dominio email non autorizzato/.test(response?.error || '')) logout(response.error);
        reject(new Error((response && response.error) || 'Errore API.'));
        return;
      }
      resolve(response.result);
    };

    script.onerror = () => {
      if (settled) return;
      cleanup();
      reject(new Error('Calendario Google momentaneamente non raggiungibile.'));
    };

    function cleanup() {
      settled = true;
      window.clearTimeout(timeoutId);
      delete window[callbackName];
      script.remove();
    }

    script.src = url.toString();
    document.body.appendChild(script);
  });
}

function resetForm() {
  els.eventForm.reset();
  els.eventId.value = '';
  els.summary.value = '';
  state.modalOriginalPayload = null;
  syncSummaryPickerButton();
  els.saveButton.textContent = 'Salva';
  els.deleteButton.disabled = true;
  els.modalEyebrow.textContent = 'Nuova richiesta';
  els.modalTitle.textContent = 'Inserisci evento';
  els.modalMeta.textContent = '';
  els.modalMeta.classList.add('hidden');
  els.modalTimestamps.textContent = '';
  els.modalTimestamps.classList.add('hidden');
  setModalStatus('');
  setFormEditable(true);
  updateSaveButtonState();
}

function logout(message) {
  const sessionToken = state.deviceSessionToken;
  clearDeviceSession();
  closePersonalShifts();
  sendPersonalShiftsMessage({ type: 'planner-logout' });
  state.idToken = '';
  state.user = null;
  state.events = [];
  state.credentialIssuedAt = 0;
  state.credentialRefreshRequestedAt = 0;
  const statusMessage = typeof message === 'string' ? message : 'Accesso disconnesso.';
  showWelcome();
  resetForm();
  els.monthGrid.innerHTML = '<div class="empty">Nessun evento caricato.</div>';
  setStatus(statusMessage);
  els.saveButton.disabled = true;
  els.openCreateModalButton.disabled = true;
  els.personalShiftsButton.disabled = true;
  els.groupShiftsButton.disabled = true;
  closeModal();
  hideOperationModal();
  window.google?.accounts?.id?.disableAutoSelect();
  if (sessionToken) jsonpRequest('revokeDeviceSession', { sessionToken }).catch(() => {});
}

function openModal() {
  els.requestModal.classList.remove('hidden');
}

function closeModal() {
  closeSummaryPicker();
  els.requestModal.classList.add('hidden');
}

function sendPersonalShiftsMessage(message) {
  if (!els.personalShiftsFrame.contentWindow) return;
  els.personalShiftsFrame.contentWindow.postMessage(message, window.location.origin);
}

function sharePersonalShiftsAuth() {
  if (!hasAuthentication() || els.personalShiftsPanel.classList.contains('hidden')) return;
  sendPersonalShiftsMessage({ type: 'planner-shared-auth', idToken: state.idToken, sessionToken: state.deviceSessionToken, view: state.shiftsView || 'personal' });
}

function openPersonalShifts(view = 'personal') {
  if (!hasAuthentication()) return;
  state.shiftsView = view === 'group' ? 'group' : 'personal';
  const title = state.shiftsView === 'group' ? 'Turni settimanali di tutti' : 'I miei turni del mese';
  document.getElementById('personalShiftsTitle').textContent = title;
  els.personalShiftsFrame.title = title;
  els.appScreen.inert = true;
  els.personalShiftsPanel.classList.remove('hidden');
  document.body.classList.add('personal-shifts-open');
  sharePersonalShiftsAuth();
  els.closePersonalShiftsButton.focus();
}

function closePersonalShifts() {
  const wasOpen = !els.personalShiftsPanel.classList.contains('hidden');
  els.appScreen.inert = false;
  els.personalShiftsPanel.classList.add('hidden');
  document.body.classList.remove('personal-shifts-open');
  if (wasOpen && hasAuthentication()) {
    (state.shiftsView === 'group' ? els.groupShiftsButton : els.personalShiftsButton).focus();
  }
}

function showOperationModal(message, title = 'Operazione in corso') {
  els.operationModal.classList.toggle('is-loading-operation', ['Accesso in corso', 'Ripristino sessione'].includes(title));
  closeModal();
  els.operationTitle.textContent = title;
  const fullName = String((state.user && state.user.name) || '').trim();
  const firstName = /^gian(?:\s|$)/i.test(fullName)
    ? 'Nico'
    : (fullName ? fullName.split(/\s+/)[0] : '');
  const personalizedMessage = firstName
    ? `${firstName}, ${message}`
    : `${message.charAt(0).toUpperCase()}${message.slice(1)}`;
  els.operationMessage.textContent = `${personalizedMessage} Un attimo di pazienza.`;
  els.operationModal.classList.remove('hidden');
}

function hideOperationModal() {
  els.operationModal.classList.add('hidden');
}

function setFormEditable(editable) {
  els.summary.disabled = !editable;
  els.summaryPickerButton.disabled = !editable || !hasAuthentication();
  els.start.disabled = !editable;
  els.end.disabled = !editable;
  els.description.disabled = !editable;
  els.deleteButton.disabled = !editable || !els.eventId.value;
  updateSaveButtonState();
}

function fillForm(event) {
  if (!eventBelongsToUser(event)) {
    setStatus('Puoi consultare esclusivamente le tue richieste.', 'error');
    return;
  }
  els.eventId.value = event.id;
  els.summary.value = event.summary || '';
  syncSummaryPickerButton();
  els.start.value = toInputDate(event.start);
  els.end.value = toInclusiveEndInputDate(event.end);
  els.description.value = event.description || '';
  state.modalOriginalPayload = getFormPayload();
  const owner = event.ownerName || 'Utente';
  els.saveButton.textContent = 'Aggiorna';
  els.modalEyebrow.textContent = event.canEdit ? 'Richiesta esistente' : 'Sola lettura';
  els.modalTitle.textContent = event.canEdit ? 'Modifica evento' : 'Evento in sola lettura';
  els.modalMeta.textContent = event.canEdit
    ? `Autore: ${owner}. Puoi modificare questa richiesta.`
    : `Autore: ${owner}. Puoi solo visualizzare questa richiesta.`;
  els.modalMeta.classList.remove('hidden');
  const stamps = [];
  const createdStamp = event.created ? formatDateTime(event.created) : '';
  const updatedStamp = event.updated ? formatDateTime(event.updated) : '';
  const createdRaw = normalizeDateTimeValue(event.created);
  const updatedRaw = normalizeDateTimeValue(event.updated);
  if (event.created) {
    stamps.push(`Creata: ${createdStamp}`);
  }
  if (event.updated) {
    const noRealModification = createdRaw !== null && updatedRaw !== null && Math.abs(updatedRaw - createdRaw) < 60000;
    stamps.push(`Modifica: ${noRealModification ? 'Nessuna' : updatedStamp}`);
  }
  if (stamps.length) {
    els.modalTimestamps.textContent = stamps.join(' • ');
    els.modalTimestamps.classList.remove('hidden');
  } else {
    els.modalTimestamps.textContent = '';
    els.modalTimestamps.classList.add('hidden');
  }
  setFormEditable(!!event.canEdit);
  openModal();
}

function prepareNewEventForDate(date) {
  resetForm();
  const key = dayKeyFromDate(date);
  els.start.value = key;
  els.end.value = key;
  openModal();
  els.summary.focus();
}

function selectDayEventPreviews(dayEvents) {
  const ownEvents = dayEvents.filter((entry) => eventBelongsToUser(entry.event));
  const otherEvents = dayEvents.filter((entry) => !eventBelongsToUser(entry.event));
  const availableOtherSlots = Math.max(0, DAY_PREVIEW_LIMIT - ownEvents.length);
  const visibleEvents = ownEvents.concat(otherEvents.slice(0, availableOtherSlots));

  return {
    visibleEvents,
    hiddenCount: dayEvents.length - visibleEvents.length,
  };
}

function renderMonthGrid() {
  const monthStart = state.visibleMonth;
  const gridStart = new Date(monthStart);
  const weekday = (monthStart.getDay() + 6) % 7;
  gridStart.setDate(monthStart.getDate() - weekday);

  const monthLabel = formatMonthTitle(monthStart);
  els.calendarTitle.textContent = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);

  const today = new Date();
  const eventsByDay = new Map();
  state.events.forEach((event) => {
    const start = eventStartDate(event);
    const lastDay = eventLastDate(event);
    let cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    while (cursor <= lastDay) {
      const key = dayKeyFromDate(cursor);
      if (!eventsByDay.has(key)) {
        eventsByDay.set(key, []);
      }
      let segmentType = 'middle';
      const isStart = sameDay(cursor, start);
      const isEnd = sameDay(cursor, lastDay);
      if (isStart && isEnd) segmentType = 'single';
      else if (isStart) segmentType = 'start';
      else if (isEnd) segmentType = 'end';
      eventsByDay.get(key).push({ event, segmentType, startTime: eventStartDate(event).getTime() });
      cursor.setDate(cursor.getDate() + 1);
    }
  });

  const cells = [];
  for (let i = 0; i < 42; i += 1) {
    const cellDate = new Date(gridStart);
    cellDate.setDate(gridStart.getDate() + i);
    const key = dayKeyFromDate(cellDate);
    const dayEvents = (eventsByDay.get(key) || [])
      .slice()
      .sort((a, b) => a.startTime - b.startTime);
    const otherMonth = cellDate.getMonth() !== monthStart.getMonth();
    const dayOfWeek = cellDate.getDay();
    const classes = [
      'day-cell',
      otherMonth ? 'other-month' : '',
      dayOfWeek === 6 ? 'saturday' : '',
      dayOfWeek === 0 ? 'sunday' : '',
      sameDay(cellDate, today) ? 'today' : '',
    ].filter(Boolean).join(' ');

    const previewSelection = selectDayEventPreviews(dayEvents);
    const totalRequests = dayEvents.length;
    const requestCountLabel = totalRequests === 1
      ? '1 richiesta'
      : `${totalRequests} richieste`;
    const hiddenLabel = previewSelection.hiddenCount === 1
      ? '1 altra richiesta non visualizzata'
      : `${previewSelection.hiddenCount} altre richieste non visualizzate`;
    const previews = previewSelection.visibleEvents.map((entry) => {
      const event = entry.event;
      const isMine = eventBelongsToUser(event);
      const mineClass = isMine ? ' mine' : ' readonly';
      const segmentClass = ` segment-${entry.segmentType}`;
      const formattedLabel = formatMiniEvent(event, entry.segmentType);
      const label = escapeHtml(formattedLabel || (isMine ? event.summary : ''));
      if (!isMine) {
        // Quando la richiesta continua su una nuova riga, il colore da solo non identifica la richiesta.
        const content = entry.segmentType === 'middle'
          ? `<span class="continuation-label">${escapeHtml(event.summary || '')}</span>`
          : label;
        return `<div class="mini-event${mineClass}${segmentClass}" data-action="locked-event">${content}</div>`;
      }
      return `<div role="button" tabindex="0" class="mini-event${mineClass}${segmentClass}" data-action="edit" data-id="${event.id}">${label}</div>`;
    }).join('');
    const overflowNotice = previewSelection.hiddenCount > 0
      ? `<div class="day-overflow-note" data-action="day-count" aria-label="${escapeHtml(hiddenLabel)}" title="${escapeHtml(hiddenLabel)}">+${previewSelection.hiddenCount} ${previewSelection.hiddenCount === 1 ? 'altra' : 'altre'}</div>`
      : '';
    const requestCount = totalRequests > 0
      ? `<div class="day-request-count" data-action="day-count" aria-label="${escapeHtml(`${requestCountLabel} in questa giornata`)}" title="${escapeHtml(`${requestCountLabel} in questa giornata`)}"><span class="day-request-count-icon" aria-hidden="true"></span><span>${totalRequests}</span></div>`
      : '';
    const monthHint = `<span class="day-month">${MONTH_LABELS[cellDate.getMonth()]}</span>`;

    cells.push(
      `<div class="${classes}" data-action="new-on-date" data-date="${key}">` +
        `<div class="day-head">` +
          `<div class="day-date">` +
            `<span class="day-date-badge">` +
              `<span class="day-weekday">${WEEKDAY_LABELS[dayOfWeek]}</span>` +
              `<span class="day-number">${cellDate.getDate()}</span>` +
            `</span>` +
            monthHint +
          `</div>` +
          requestCount +
        `</div>` +
        `<div class="day-events">${previews}${overflowNotice}</div>` +
      `</div>`
    );
  }

  const rows = [];
  for (let i = 0; i < cells.length; i += 7) {
    rows.push(`<div class="week-row">${cells.slice(i, i + 7).join('')}</div>`);
  }

  els.monthGrid.innerHTML = rows.join('');
}

function loadBootstrap(options = {}) {
  if (!hasAuthentication()) return Promise.resolve(false);
  const credential = state.deviceSessionToken || state.idToken;
  registerActivity();
  setBusy(true);
  setStatus('Caricamento eventi...');
  return jsonpRequest('bootstrap', { idToken: state.idToken })
    .then((data) => {
      if (!hasAuthentication() || credential !== (state.deviceSessionToken || state.idToken)) return false;
      const firstAccess = !state.isAuthenticated;
      state.user = data.user || null;
      state.events = data.events || [];
      showApp();
      els.userPicture.hidden = !data.user.picture;
      if (data.user.picture) els.userPicture.src = data.user.picture;
      els.userName.textContent = data.user.name || 'Utente';
      if (firstAccess) {
        state.visibleMonth = startOfMonth(new Date());
      }
      renderMonthGrid();
      setStatus('');
      setBusy(false);
      return true;
    })
    .catch((error) => {
      setBusy(false);
      setStatus(error.message, 'error');
      if (options.rethrow) {
        throw error;
      }
    });
}

function getFormPayload() {
  return {
    id: els.eventId.value,
    summary: String(els.summary.value || '').trim(),
    start: fromInputDateStart(els.start.value),
    end: fromInputDateEndExclusive(els.end.value),
    description: els.description.value,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Rome',
  };
}

function comparablePayload(payload) {
  return JSON.stringify({
    id: String(payload.id || ''),
    summary: String(payload.summary || '').trim(),
    start: String(payload.start || ''),
    end: String(payload.end || ''),
    description: String(payload.description || '').trim(),
  });
}

function formHasRealChanges() {
  if (!els.eventId.value || !state.modalOriginalPayload) return true;
  return comparablePayload(getFormPayload()) !== comparablePayload(state.modalOriginalPayload);
}

function normalizeRequestType(value) {
  return String(value || '').trim().toUpperCase();
}

function findDuplicateRequestDay(payload) {
  const requestType = normalizeRequestType(payload.summary);
  const requestStart = String(payload.start || '');
  const requestEnd = String(payload.end || '');
  const currentId = String(payload.id || '');

  if (!requestType || !requestStart || !requestEnd) return '';

  for (const existing of state.events) {
    if (!eventBelongsToUser(existing)) continue;
    if (currentId && String(existing.id || '') === currentId) continue;
    if (normalizeRequestType(existing.summary) !== requestType) continue;

    const existingStart = toInputDate(existing.start);
    const existingEnd = toInputDate(existing.end);
    if (!existingStart || !existingEnd) continue;

    if (requestStart < existingEnd && existingStart < requestEnd) {
      return requestStart > existingStart ? requestStart : existingStart;
    }
  }

  return '';
}

function duplicateRequestMessage(day) {
  const formattedDay = new Intl.DateTimeFormat('it-IT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(parseCalendarDate(day));
  return `${DUPLICATE_REQUEST_PREFIX}${formattedDay}.`;
}

function isDateRangeInvalid() {
  return !!(els.start.value && els.end.value && els.end.value < els.start.value);
}

function validateDateRange() {
  const invalid = isDateRangeInvalid();
  if (invalid) {
    setModalStatus(DATE_RANGE_WARNING);
  } else if (els.modalStatus.textContent === DATE_RANGE_WARNING) {
    setModalStatus('');
  }
  return !invalid;
}

function updateSaveButtonState() {
  if (!hasAuthentication() || els.summary.disabled) {
    els.saveButton.disabled = true;
    return;
  }
  if (!validateDateRange()) {
    els.saveButton.disabled = true;
    return;
  }
  if (!els.eventId.value) {
    els.saveButton.disabled = false;
    return;
  }
  els.saveButton.disabled = !formHasRealChanges();
}

function saveEvent(event) {
  event.preventDefault();
  registerActivity();
  const payload = getFormPayload();
  if (!payload.summary) {
    setStatus('Seleziona un tipo di richiesta.', 'error');
    return;
  }
  if (!payload.start || !payload.end) {
    setStatus('Seleziona il giorno iniziale e finale.', 'error');
    return;
  }
  if (!validateDateRange()) {
    setStatus('');
    return;
  }
  if (payload.id && !formHasRealChanges()) {
    setStatus('');
    return;
  }
  const duplicateDay = findDuplicateRequestDay(payload);
  if (duplicateDay) {
    const message = duplicateRequestMessage(duplicateDay);
    setModalStatus(message);
    setStatus(message, 'error');
    return;
  }
  const action = payload.id ? 'update' : 'create';
  setBusy(true);
  setModalStatus('');
  showOperationModal(action === 'create'
    ? 'sto inserendo la tua richiesta nel calendario.'
    : 'sto aggiornando la tua richiesta nel calendario.');
  setStatus('');
  jsonpRequest(action, {
    idToken: state.idToken,
    payload: encodePayload(payload),
  })
    .then(() => loadBootstrap({ rethrow: true }))
    .then(() => {
      hideOperationModal();
      resetForm();
    })
    .catch((error) => {
      hideOperationModal();
      setBusy(false);
      setModalStatus(error.message);
      setStatus(error.message, 'error');
      if (hasAuthentication()) openModal();
    });
}

function deleteCurrentEvent() {
  const eventId = els.eventId.value;
  if (!eventId) return;
  registerActivity();
  setBusy(true);
  setModalStatus('');
  showOperationModal('sto cancellando la tua richiesta dal calendario.');
  setStatus('');
  jsonpRequest('delete', {
    idToken: state.idToken,
    eventId: eventId,
  })
    .then(() => loadBootstrap({ rethrow: true }))
    .then(() => {
      hideOperationModal();
      resetForm();
    })
    .catch((error) => {
      hideOperationModal();
      setBusy(false);
      setModalStatus(error.message);
      setStatus(error.message, 'error');
      if (hasAuthentication()) openModal();
    });
}

async function onGoogleCredential(response) {
  if (!response.credential) return;
  const wasAuthenticated = state.isAuthenticated;
  state.idToken = response.credential || '';
  if (!hasAuthentication()) return;
  const credential = state.idToken;
  try {
    const session = await jsonpRequest('createDeviceSession', { idToken: state.idToken });
    if (state.idToken !== credential) {
      jsonpRequest('revokeDeviceSession', { sessionToken: session.sessionToken }).catch(() => {});
      return;
    }
    state.deviceSessionToken = session.sessionToken;
    state.idToken = '';
    try { saveDeviceSession(session); } catch (error) { /* Session remains usable in memory. */ }
  } catch (error) {
    // The current Google credential remains usable if session creation fails.
  }
  if (!hasAuthentication()) return;
  state.credentialIssuedAt = Date.now();
  state.credentialRefreshRequestedAt = 0;
  els.saveButton.disabled = false;
  els.openCreateModalButton.disabled = false;
  els.personalShiftsButton.disabled = false;
  els.groupShiftsButton.disabled = false;
  if (wasAuthenticated) {
    sharePersonalShiftsAuth();
    return;
  }
  showOperationModal('sto verificando il tuo accesso allo spazio riservato.', 'Accesso in corso');
  loadBootstrap().finally(() => hideOperationModal());
}

async function initGoogleIdentity() {
  showWelcome();
  resetForm();
  renderSummaryPickerOptions();
  closeModal();
  els.saveButton.disabled = true;
  els.openCreateModalButton.disabled = true;
  els.personalShiftsButton.disabled = true;
  els.groupShiftsButton.disabled = true;
  const savedSession = readDeviceSession();
  if (savedSession) {
    state.deviceSessionToken = savedSession.sessionToken;
    showOperationModal('ripristino il tuo accesso allo spazio riservato.', 'Ripristino sessione');
    try {
      const restored = await loadBootstrap({ rethrow: true });
      if (restored) { sharePersonalShiftsAuth(); return; }
    } catch (error) {
      if (state.deviceSessionToken) return;
    } finally {
      hideOperationModal();
    }
  }
  google.accounts.id.initialize({
    client_id: CONFIG.GOOGLE_CLIENT_ID,
    callback: onGoogleCredential,
    auto_select: true,
  });

  google.accounts.id.renderButton(els.signin, {
    theme: 'outline',
    size: 'large',
    shape: 'pill',
    text: 'signin_with',
  });
  google.accounts.id.prompt();
}

document.addEventListener('click', (event) => {
  registerActivity();
  const target = resolveEventElement(event.target);
  if (!target) return;
  const lockedEvent = target.closest('[data-action="locked-event"]');
  if (lockedEvent) {
    event.stopPropagation();
    setStatus('Puoi consultare esclusivamente le tue richieste.', 'error');
    return;
  }
  const dayCount = target.closest('[data-action="day-count"]');
  if (dayCount) {
    event.stopPropagation();
    return;
  }
  const button = target.closest('[data-action="edit"]');
  if (button) {
    event.stopPropagation();
    const selected = state.events.find((item) => item.id === button.dataset.id);
    if (!selected) return;
    fillForm(selected);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return;
  }

  const dayCell = target.closest('[data-action="new-on-date"]');
  if (!dayCell) return;
  const dateParts = dayCell.dataset.date.split('-').map(Number);
  prepareNewEventForDate(new Date(dateParts[0], dateParts[1] - 1, dateParts[2]));
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

document.addEventListener('keydown', (event) => {
  registerActivity();
  if (event.key === 'Escape' && !els.personalShiftsPanel.classList.contains('hidden')) {
    closePersonalShifts();
    return;
  }
  const targetElement = resolveEventElement(event.target);
  const target = targetElement ? targetElement.closest('[data-action="edit"]') : null;
  if (!target) return;
  if (event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  const selected = state.events.find((item) => item.id === target.dataset.id);
  if (!selected) return;
  fillForm(selected);
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') refreshGoogleCredentialIfNeeded();
});

document.addEventListener('input', registerActivity, true);
document.addEventListener('pointerdown', registerActivity, true);
document.addEventListener('touchstart', registerActivity, { passive: true });

els.eventForm.addEventListener('submit', saveEvent);
['input', 'change'].forEach((eventName) => {
  els.start.addEventListener(eventName, updateSaveButtonState);
  els.end.addEventListener(eventName, updateSaveButtonState);
  els.description.addEventListener(eventName, updateSaveButtonState);
});
els.summaryPickerButton.addEventListener('click', openSummaryPicker);
els.summaryPickerClose.addEventListener('click', closeSummaryPicker);
els.summaryPicker.addEventListener('click', (event) => {
  if (event.target === els.summaryPicker) {
    closeSummaryPicker();
    return;
  }
  const option = resolveEventElement(event.target)?.closest('.picker-option');
  if (option) {
    setSummaryValue(option.dataset.value || '');
  }
});
els.deleteButton.addEventListener('click', deleteCurrentEvent);
els.resetButton.addEventListener('click', () => {
  resetForm();
  openModal();
});
els.openCreateModalButton.addEventListener('click', () => {
  resetForm();
  openModal();
});
els.requestsButton.addEventListener('click', () => {
  if (!hasAuthentication()) return;
  showRequests(true);
  els.backToMenuButton.focus();
});
els.backToMenuButton.addEventListener('click', () => {
  showRequests(false);
  els.requestsButton.focus();
});
els.personalShiftsButton.addEventListener('click', () => openPersonalShifts('personal'));
els.groupShiftsButton.addEventListener('click', () => openPersonalShifts('group'));
els.closePersonalShiftsButton.addEventListener('click', closePersonalShifts);
els.personalShiftsPanel.addEventListener('click', (event) => {
  if (event.target === els.personalShiftsPanel) closePersonalShifts();
});
els.personalShiftsFrame.addEventListener('load', sharePersonalShiftsAuth);
window.addEventListener('message', (event) => {
  if (event.origin !== window.location.origin || event.source !== els.personalShiftsFrame.contentWindow) return;
  if (event.data?.type === 'planner-turni-ready') sharePersonalShiftsAuth();
  if (event.data?.type === 'planner-activity') registerActivity();
});
els.closeModalButton.addEventListener('click', closeModal);
els.logoutButton.addEventListener('click', () => logout());
els.prevMonthButton.addEventListener('click', () => {
  state.visibleMonth = addMonths(state.visibleMonth, -1);
  renderMonthGrid();
});
els.nextMonthButton.addEventListener('click', () => {
  state.visibleMonth = addMonths(state.visibleMonth, 1);
  renderMonthGrid();
});
els.requestModal.addEventListener('click', (event) => {
  if (event.target === els.requestModal) {
    closeModal();
  }
});
window.addEventListener('storage', (event) => {
  if (event.key === CONFIG.DEVICE_SESSION_STORAGE_KEY && !event.newValue && state.deviceSessionToken) logout('Sessione terminata su questo dispositivo.');
});
window.addEventListener('load', initGoogleIdentity);
