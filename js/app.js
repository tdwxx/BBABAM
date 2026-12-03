const SCREEN = {
  STATE: 'screenState',
  REVIEW: 'screenReview',
  BATTERY: 'screenBattery',
  PRACTICE: 'screenPractice',
  TIMER: 'screenTimer',
  FINISH: 'screenFinish',
  GUIDE: 'screenGuide',
  COVER: 'screenCover',
};

const DURATIONS = [1, 3, 5, 30, 60];

// 쉬는 시간별로 배터리가 얼마나 차오르는지(%). 화면에는 숫자 없이 그림으로만 보여줘요
const CHARGE_GAIN = { 1: 4, 3: 8, 5: 12, 30: 25, 60: 35 };

function formatMinutes(min) {
  return min === 60 ? '1시간' : `${min}분`;
}

const FINISH_MESSAGES = [
  '조금이라도 충전됐길 바라요.',
  '잠깐의 쉼도 충분히 의미 있어요.',
  '여기까지 온 것만으로도 잘했어요.',
];

const session = {
  state: null,
  practiceId: null,
  duration: 3,
  timer: null,
  breathTimer: null,
  secondsLeft: 0,
  cueIndex: 0,
  lastLogAt: null,
  endAt: 0,
  chargeFrom: 0,
  chargeTo: 0,
  paused: false,
  pausedLeftMs: 0,
  activePractice: null,
};

// 화면이 바뀌면 키보드와 스크린 리더 사용자가 길을 잃지 않게 새 화면의 제목으로 포커스를 옮겨요
const SCREEN_FOCUS_TARGET = {
  screenTimer: '#timerCue',
  screenFinish: '#finishMessage',
  screenCover: '#coverBtn',
};

function showScreen(id) {
  // 쉬는 도중에 다른 화면으로 넘어가지 않게, 타이머 화면에서는 돌아보기와 안내 버튼을 숨겨요.
  // 표지 화면에서는 위쪽 버튼을 모두 숨겨서 그림만 보이게 해요
  const onTimer = id === SCREEN.TIMER;
  const onCover = id === SCREEN.COVER;
  document.getElementById('reviewToggleBtn').hidden = onTimer || onCover;
  document.getElementById('guideToggleBtn').hidden = onTimer || onCover;
  document.getElementById('soundToggleBtn').hidden = onCover;
  document.querySelectorAll('.screen').forEach((el) => el.classList.remove('active'));
  const screen = document.getElementById(id);
  screen.classList.add('active');
  const target = screen.querySelector(SCREEN_FOCUS_TARGET[id] || 'h1');
  if (target) {
    // 버튼이나 입력칸은 원래 포커스를 받을 수 있어서 tabindex를 바꾸지 않아요
    if (!target.matches('button, a, input, textarea')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }
}

function setBatteryLevel(fillEl, pct) {
  fillEl.style.width = `${pct}%`;
  fillEl.style.background = batteryColor(pct);
}

function batteryColor(pct) {
  if (pct <= 25) return getComputedStyle(document.documentElement).getPropertyValue('--battery-low');
  if (pct <= 55) return getComputedStyle(document.documentElement).getPropertyValue('--battery-mid');
  return getComputedStyle(document.documentElement).getPropertyValue('--battery-good');
}

function renderStateCards() {
  const grid = document.getElementById('stateGrid');
  grid.innerHTML = '';
  STATES.forEach((s) => {
    const btn = document.createElement('button');
    btn.className = 'state-card';
    btn.innerHTML = `<span class="emoji" aria-hidden="true">${s.emoji}</span><span>${s.label}</span>`;
    btn.addEventListener('click', () => selectState(s.id));
    grid.appendChild(btn);
  });
}

function applyTheme(theme) {
  document.documentElement.style.setProperty('--bg', theme || '#fdf8f3');
}

function selectState(id) {
  const s = getStateById(id);
  if (!s) return;
  session.state = s;
  storageSet(STATE_STORAGE_KEY, JSON.stringify({ id: s.id, at: Date.now() }));
  session.practiceId = s.suggested[0];
  session.duration = s.defaultMinutes;
  renderPracticeScreen(s);
  markSelectedDuration();
  updateStartButton();
  applyTheme(s.theme);
  renderBatteryScreen(s);
  showScreen(SCREEN.BATTERY);
}

function renderBatteryScreen(s) {
  document.getElementById('batteryMessage').textContent = pickRandom(s.messages);
  document.getElementById('batteryPercent').textContent = `${s.battery}%`;
  const fill = document.getElementById('batteryFill');
  fill.style.height = '100%';
  fill.style.width = '0%';
  fill.style.background = batteryColor(s.battery);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      fill.style.width = `${s.battery}%`;
    });
  });
}

function createPracticeCard(p, suggested) {
  const card = document.createElement('button');
  card.className = 'practice-card' + (suggested ? ' suggested' : '');
  card.dataset.id = p.id;
  card.innerHTML = `<span class="emoji" aria-hidden="true">${p.emoji}</span><span class="titles"><strong>${p.title}</strong><span>${p.description}</span></span>`;
  card.addEventListener('click', () => {
    session.practiceId = p.id;
    markSelectedPractice();
    updateStartButton();
  });
  return card;
}

function addPracticeGroupTitle(list, text) {
  const title = document.createElement('p');
  title.className = 'practice-group-title';
  title.textContent = text;
  list.appendChild(title);
}

function renderPracticeScreen(state) {
  const list = document.getElementById('practiceList');
  list.innerHTML = '';
  const suggestedIds = state ? state.suggested : [];
  const suggested = suggestedIds.map(getPracticeById).filter(Boolean);
  const others = REST_PRACTICES.filter((p) => !suggestedIds.includes(p.id));

  if (suggested.length) {
    addPracticeGroupTitle(list, '지금은 이런 게 잘 맞을 수 있어요');
    suggested.forEach((p) => list.appendChild(createPracticeCard(p, true)));
    addPracticeGroupTitle(list, '다른 쉼도 있어요');
  }
  others.forEach((p) => list.appendChild(createPracticeCard(p, false)));
  markSelectedPractice();
}

function markSelectedPractice() {
  document.querySelectorAll('.practice-card').forEach((c) => {
    const on = c.dataset.id === session.practiceId;
    c.classList.toggle('selected', on);
    c.setAttribute('aria-pressed', String(on));
  });
}

function markSelectedDuration() {
  document.querySelectorAll('.duration-chip').forEach((c) => {
    const on = parseInt(c.dataset.min, 10) === session.duration;
    c.classList.toggle('selected', on);
    c.setAttribute('aria-pressed', String(on));
  });
}

function renderDurationChips() {
  const row = document.getElementById('durationRow');
  row.innerHTML = '';
  DURATIONS.forEach((min) => {
    const chip = document.createElement('button');
    chip.className = 'duration-chip';
    chip.dataset.min = String(min);
    chip.textContent = formatMinutes(min);
    row.appendChild(chip);
    chip.addEventListener('click', () => {
      session.duration = parseInt(chip.dataset.min, 10);
      markSelectedDuration();
      updateStartButton();
    });
  });
}

function updateStartButton() {
  const btn = document.getElementById('startPracticeBtn');
  btn.disabled = !session.practiceId;
}

function startPractice() {
  const practice = getPracticeById(session.practiceId);
  if (!practice) return;

  session.secondsLeft = session.duration * 60;
  session.endAt = Date.now() + session.secondsLeft * 1000;
  session.chargeFrom = session.state ? session.state.battery : 50;
  session.chargeTo = Math.min(100, session.chargeFrom + (CHARGE_GAIN[session.duration] || 10));
  session.activePractice = practice;
  session.paused = false;
  syncPauseButton();
  session.cueIndex = 0;
  requestWakeLock();

  showScreen(SCREEN.TIMER);
  document.getElementById('timerCue').textContent = practice.cues[0];
  tickTimer(practice);
  playStartChime();
  renderAmbientRow();

  const ring = document.getElementById('timerRing');
  if (practice.id === 'breathing') {
    ring.classList.add('breathing');
    startBreathCycle();
  } else {
    ring.classList.remove('breathing');
    document.getElementById('breathLabel').hidden = true;
  }

  clearInterval(session.timer);
  session.timer = setInterval(advanceTimer, 1000);
  if (!isSoundEnabled()) {
    showAmbientHint('소리가 꺼져 있어요. 오른쪽 위 🔇를 누르면 켜져요.');
  }
}

// 화면이 꺼지거나 탭이 가려져도 시간이 어긋나지 않게, 끝나는 시각 기준으로 남은 시간을 계산해요
function advanceTimer() {
  const practice = session.activePractice;
  if (!practice || session.paused) return;
  session.secondsLeft = Math.max(0, Math.ceil((session.endAt - Date.now()) / 1000));
  tickTimer(practice);
  if (session.secondsLeft <= 0) {
    clearInterval(session.timer);
    finishPractice(practice);
  }
}

function syncPauseButton() {
  const btn = document.getElementById('pausePracticeBtn');
  btn.textContent = session.paused ? '이어서 쉬기' : '잠깐 멈추기';
  document.getElementById('timerRing').classList.toggle('paused', session.paused);
}

function pausePractice() {
  if (!session.activePractice || session.paused) return;
  session.paused = true;
  session.pausedLeftMs = Math.max(0, session.endAt - Date.now());
  clearInterval(session.timer);
  clearInterval(session.breathTimer);
  document.getElementById('timerRing').classList.remove('breathing');
  if (session.activePractice.id === 'breathing') setBreathLabel('잠깐 멈췄어요');
  stopAmbientAudio();
  releaseWakeLock();
  syncPauseButton();
}

function resumePractice() {
  const practice = session.activePractice;
  if (!practice || !session.paused) return;
  session.paused = false;
  session.endAt = Date.now() + session.pausedLeftMs;
  clearInterval(session.timer);
  session.timer = setInterval(advanceTimer, 1000);
  if (practice.id === 'breathing') {
    document.getElementById('timerRing').classList.add('breathing');
    startBreathCycle();
  }
  const ambientId = getAmbientSelection();
  if (ambientId) startAmbient(ambientId);
  requestWakeLock();
  syncPauseButton();
}

function togglePause() {
  if (session.paused) {
    resumePractice();
  } else {
    pausePractice();
  }
}

let wakeLock = null;

async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      const lock = await navigator.wakeLock.request('screen');
      if (!session.activePractice) {
        // 요청이 끝나기 전에 쉼이 끝났거나 멈췄다면 바로 놓아줘요
        lock.release().catch(() => {});
        return;
      }
      wakeLock = lock;
      lock.addEventListener('release', () => { if (wakeLock === lock) wakeLock = null; });
    }
  } catch (e) {
    /* wake lock not available, skip */
  }
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

// 숨 고르기 안내음(들숨/날숨 소리, 진동)은 짧은 쉼에서만 내요. 긴 쉼에서는 계속 울리면 거슬려서 화면의 링만 움직여요
const BREATH_CUE_MAX_MINUTES = 5;

function shouldPlayBreathCue() {
  return session.duration <= BREATH_CUE_MAX_MINUTES && !getAmbientSelection();
}

const BREATH_LABELS = { in: '천천히 들이쉬어요', out: '천천히 내쉬어요' };

// 안내음을 끄거나 움직임을 줄인 사람도 따라 할 수 있게 글자로도 보여줘요
function setBreathLabel(text) {
  const label = document.getElementById('breathLabel');
  label.textContent = text;
  label.hidden = false;
}

function startBreathCycle() {
  let phase = 'in';
  const cue = () => {
    setBreathLabel(BREATH_LABELS[phase]);
    if (!shouldPlayBreathCue()) return;
    playBreathTone(phase);
    vibrate(phase === 'in' ? 120 : [60, 40, 60]);
  };
  cue();
  clearInterval(session.breathTimer);
  session.breathTimer = setInterval(() => {
    phase = phase === 'in' ? 'out' : 'in';
    cue();
  }, 4000);
}

function stopBreathCycle() {
  clearInterval(session.breathTimer);
  document.getElementById('breathLabel').hidden = true;
  document.getElementById('timerRing').classList.remove('breathing');
}

const LONG_SESSION_SECONDS = 10 * 60;
const LONG_CUE_SECONDS = 120;

function tickTimer(practice) {
  const total = session.duration * 60;
  const elapsed = total - session.secondsLeft;
  const pct = Math.min(100, Math.round((elapsed / total) * 100));
  document.getElementById('timerRing').style.setProperty('--progress', `${pct}%`);
  setBatteryLevel(
    document.getElementById('timerBatteryFill'),
    session.chargeFrom + (session.chargeTo - session.chargeFrom) * (pct / 100)
  );

  const mins = Math.floor(session.secondsLeft / 60);
  const secs = session.secondsLeft % 60;
  document.getElementById('timerCount').textContent = `${mins}:${String(secs).padStart(2, '0')}`;

  const lastCue = practice.cues.length - 1;
  let nextIndex;
  if (total > LONG_SESSION_SECONDS) {
    // 긴 시간에는 문구를 천천히 돌려 보여주고, 마무리 문구는 마지막 1분에만 보여줘요
    nextIndex = session.secondsLeft <= 60 ? lastCue : Math.floor(elapsed / LONG_CUE_SECONDS) % lastCue;
  } else {
    nextIndex = Math.min(Math.floor((elapsed / total) * practice.cues.length), lastCue);
  }
  if (nextIndex !== session.cueIndex) {
    session.cueIndex = nextIndex;
    document.getElementById('timerCue').textContent = practice.cues[nextIndex];
  }
}

function stopPractice() {
  if (session.duration > 1 && !window.confirm('그만할까요? 지금까지 쉰 시간은 기록되지 않아요.')) return;
  clearInterval(session.timer);
  session.activePractice = null;
  session.paused = false;
  releaseWakeLock();
  stopBreathCycle();
  stopAmbientAudio();
  applyTheme(null);
  showScreen(SCREEN.STATE);
}

function finishPractice(practice) {
  document.getElementById('finishWrap').classList.remove('closed');
  document.getElementById('finishHomeBtn').hidden = true;
  session.activePractice = null;
  session.paused = false;
  releaseWakeLock();
  stopBreathCycle();
  stopAmbientAudio();
  playEndChime();
  logCompletion(practice);
  showScreen(SCREEN.FINISH);
  document.getElementById('finishMessage').textContent = pickRandom(FINISH_MESSAGES);
  document.getElementById('finishLog').textContent = `지금까지 총 ${getLogCount()}번 충전했어요`;
  document.getElementById('noteInput').value = '';
  const shell = document.getElementById('finishBattery');
  const fill = document.getElementById('finishBatteryFill');
  fill.style.transition = 'none';
  setBatteryLevel(fill, session.chargeFrom);
  void fill.offsetWidth;
  fill.style.transition = '';
  shell.classList.remove('pulse');
  void shell.offsetWidth;
  shell.classList.add('pulse');
  requestAnimationFrame(() => setBatteryLevel(fill, session.chargeTo));
}

function logCompletion(practice) {
  const log = readLog();
  const entry = {
    stateId: session.state ? session.state.id : null,
    battery: session.state ? session.state.battery : null,
    practiceId: practice.id,
    minutes: session.duration,
    chargedTo: session.chargeTo,
    note: '',
    at: Date.now(),
  };
  log.push(entry);
  writeLog(log);
  session.lastLogAt = entry.at;
}

function saveNoteIfAny() {
  if (session.lastLogAt === null) return;
  const note = document.getElementById('noteInput').value.trim();
  if (!note) return;
  const log = readLog();
  const entry = log.find((e) => e.at === session.lastLogAt);
  if (entry) {
    entry.note = note;
    writeLog(log);
  }
}

function resetToStart() {
  session.practiceId = null;
  session.duration = 3;
  markSelectedPractice();
  markSelectedDuration();
  updateStartButton();
  applyTheme(null);
  showScreen(SCREEN.STATE);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatLogDate(ts) {
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

// 최근 2주 동안 쉬어 간 날을 색으로 보여줘요. 숫자 평가 없이 쉰 시간이 길수록 짙어져요
function renderReviewCalendar(logs) {
  const box = document.getElementById('reviewCalendar');
  box.hidden = logs.length === 0;
  if (logs.length === 0) return;

  const minutesByDay = {};
  logs.forEach((entry) => {
    const key = dayKey(entry.at);
    minutesByDay[key] = (minutesByDay[key] || 0) + (entry.minutes || 0);
  });

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d);
  }

  const cells = days.map((d, idx) => {
    const minutes = minutesByDay[dayKey(d.getTime())] || 0;
    const level = minutes === 0 ? 0 : minutes < 5 ? 1 : minutes < 30 ? 2 : 3;
    const today = idx === days.length - 1 ? ' today' : '';
    const title = minutes ? `${d.getMonth() + 1}/${d.getDate()} 쉬어 간 날` : `${d.getMonth() + 1}/${d.getDate()}`;
    return `<div class="cal-day level-${level}${today}" title="${title}" aria-hidden="true">${d.getDate()}</div>`;
  });

  const restDays = days.filter((d) => minutesByDay[dayKey(d.getTime())]).length;
  box.innerHTML = `<p class="review-calendar-title">최근 2주, 쉬어 간 날이 색으로 표시돼요</p><div class="review-calendar-grid" role="img" aria-label="최근 2주 중 ${restDays}일 쉬었어요">${cells.join('')}</div>`;
}

function renderReviewScreen() {
  const list = document.getElementById('reviewList');
  const log = readLog().slice().reverse();
  document.getElementById('reviewClearBtn').hidden = log.length === 0;
  renderReviewCalendar(log);

  if (log.length === 0) {
    list.innerHTML = '<p class="review-empty">아직 기록이 없어요. 쉬고 나면 여기 조금씩 쌓일 거예요.</p>';
    return;
  }

  list.innerHTML = '';
  log.forEach((entry) => {
    const s = getStateById(entry.stateId);
    const p = getPracticeById(entry.practiceId);
    const row = document.createElement('div');
    row.className = 'review-item';
    const parts = [
      `<span class="review-date">${formatLogDate(entry.at)}</span>`,
      s ? `<span>${s.emoji} ${s.label}</span>` : '',
      p ? `<span>${p.emoji} ${p.title} · ${formatMinutes(entry.minutes)}</span>` : '',
    ].filter(Boolean);
    row.innerHTML = `<div class="review-meta">${parts.join(' · ')}</div>${
      entry.note ? `<div class="review-note">"${escapeHtml(entry.note)}"</div>` : ''
    }`;
    list.appendChild(row);
  });
}

function renderAmbientRow() {
  const row = document.getElementById('ambientRow');
  row.innerHTML = '';
  const current = getAmbientSelection();

  const noneChip = document.createElement('button');
  noneChip.className = `ambient-chip${current ? '' : ' selected'}`;
  noneChip.textContent = '🚫 없음';
  noneChip.setAttribute('aria-pressed', String(!current));
  noneChip.addEventListener('click', () => {
    clearAmbientSelection();
    renderAmbientRow();
  });
  row.appendChild(noneChip);

  AMBIENT_SOUNDS.forEach((a) => {
    const chip = document.createElement('button');
    chip.className = `ambient-chip${current === a.id ? ' selected' : ''}`;
    chip.textContent = `${a.emoji} ${a.label}`;
    chip.setAttribute('aria-pressed', String(current === a.id));
    chip.addEventListener('click', () => {
      if (!a.external && !isSoundEnabled()) {
        setSoundEnabled(true);
        syncSoundToggle();
      }
      startAmbient(a.id);
      renderAmbientRow();
    });
    row.appendChild(chip);
  });
}

function syncSoundToggle() {
  const btn = document.getElementById('soundToggleBtn');
  const on = isSoundEnabled();
  btn.textContent = on ? '🔊' : '🔇';
  btn.classList.toggle('on', on);
  btn.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
  btn.setAttribute('aria-pressed', String(on));
}

function renderSoundToggle() {
  const btn = document.getElementById('soundToggleBtn');
  syncSoundToggle();
  btn.addEventListener('click', () => {
    setSoundEnabled(!isSoundEnabled());
    syncSoundToggle();
    if (isSoundEnabled()) {
      getAudioContext();
      playTone(660, 0.2);
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  renderStateCards();
  renderPracticeScreen(null);
  renderDurationChips();
  markSelectedDuration();
  renderSoundToggle();

  document.getElementById('goToPracticeBtn').addEventListener('click', () => {
    showScreen(SCREEN.PRACTICE);
  });
  document.getElementById('batteryBackBtn').addEventListener('click', () => {
    applyTheme(null);
    showScreen(SCREEN.STATE);
  });
  document.getElementById('practiceBackBtn').addEventListener('click', () => {
    showScreen(SCREEN.BATTERY);
  });
  document.getElementById('reviewClearBtn').addEventListener('click', () => {
    if (!window.confirm('지금까지의 기록을 모두 지울까요? 되돌릴 수 없어요.')) return;
    storageRemove(LOG_STORAGE_KEY);
    session.lastLogAt = null;
    renderReviewScreen();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session.activePractice && !session.paused) {
      advanceTimer();
      requestWakeLock();
    }
  });
  document.getElementById('startPracticeBtn').addEventListener('click', startPractice);
  document.getElementById('stopPracticeBtn').addEventListener('click', stopPractice);
  document.getElementById('pausePracticeBtn').addEventListener('click', togglePause);
  document.getElementById('restartBtn').addEventListener('click', () => {
    saveNoteIfAny();
    resetToStart();
  });
  document.getElementById('repeatBtn').addEventListener('click', () => {
    saveNoteIfAny();
    startPractice();
  });
  document.getElementById('closeBtn').addEventListener('click', () => {
    saveNoteIfAny();
    document.getElementById('finishWrap').classList.add('closed');
    document.getElementById('finishMessage').textContent = '언제든 다시 와도 좋아요. 잘 쉬었어요.';
    const home = document.getElementById('finishHomeBtn');
    home.hidden = false;
    home.focus();
  });
  document.getElementById('finishHomeBtn').addEventListener('click', resetToStart);

  document.getElementById('reviewToggleBtn').addEventListener('click', () => {
    renderReviewScreen();
    showScreen(SCREEN.REVIEW);
  });
  document.getElementById('reviewBackBtn').addEventListener('click', () => {
    showScreen(SCREEN.STATE);
  });

  // 안내 화면: 열기 전의 화면을 기억해 두었다가 돌아가요
  let guideReturnTo = SCREEN.STATE;
  const closeGuide = () => showScreen(guideReturnTo);
  document.getElementById('guideToggleBtn').addEventListener('click', () => {
    if (currentScreenId() === SCREEN.GUIDE) {
      closeGuide();
      return;
    }
    guideReturnTo = currentScreenId() || SCREEN.STATE;
    showScreen(SCREEN.GUIDE);
  });
  document.getElementById('guideBackBtn').addEventListener('click', closeGuide);

  // 앱을 열면 표지 카드를 먼저 보여주고, 누르면 들어가요
  document.getElementById('coverBtn').addEventListener('click', () => showScreen(SCREEN.STATE));
  showScreen(SCREEN.COVER);
  bindKeyboardShortcuts();
});
