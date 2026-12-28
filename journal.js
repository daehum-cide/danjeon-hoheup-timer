/* 9장: 회원가입/로그인/비밀번호 찾기 + 조식 일지 작성/대시보드 */
import { supabase, onAuthChange, signIn, signUp, signOut, requestPasswordReset } from "./supabase-client.js";
import { flushPracticeQueue, formatDuration, onPracticeSaved, openPracticeNotes } from "./practice-sync.js";

function toast(message, duration) {
  if (typeof window.showToast === "function") window.showToast(message, duration);
}

/* ---------- 요소 참조 ---------- */
const journalBtn = document.getElementById("journalBtn");
const authStatus = document.getElementById("authStatus");

const authModalOverlay = document.getElementById("authModalOverlay");
const authModalClose = document.getElementById("authModalClose");
const authMessage = document.getElementById("authMessage");

const journalModalOverlay = document.getElementById("journalModalOverlay");
const journalModalClose = document.getElementById("journalModalClose");
const journalForm = document.getElementById("journalForm");
const journalDateInput = document.getElementById("journalDate");
const journalTimeInput = document.getElementById("journalTime");
const journalSettingsSummary = document.getElementById("journalSettingsSummary");
const journalMemoInput = document.getElementById("journalMemo");
const journalFormMessage = document.getElementById("journalFormMessage");

const sumWeekEl = document.getElementById("sumWeek");
const sumMonthEl = document.getElementById("sumMonth");
const sumTotalEl = document.getElementById("sumTotal");
const journalListEl = document.getElementById("journalList");
const journalChartCanvas = document.getElementById("journalChart");

let currentSession = null;
let journalChart = null;

/* ---------- 로그인 상태 ---------- */
onAuthChange((session) => {
  currentSession = session;
  renderAuthStatus();
});

function renderAuthStatus() {
  authStatus.innerHTML = "";
  if (!currentSession) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "link-btn";
    btn.textContent = "로그인";
    btn.addEventListener("click", () => openAuthModal("signin"));
    authStatus.appendChild(btn);
    return;
  }
  const emailSpan = document.createElement("span");
  emailSpan.textContent = currentSession.user.email;
  emailSpan.className = "auth-email";
  const logoutBtn = document.createElement("button");
  logoutBtn.type = "button";
  logoutBtn.className = "link-btn";
  logoutBtn.textContent = "로그아웃";
  logoutBtn.addEventListener("click", async () => {
    await signOut();
    toast("로그아웃했어요.");
  });
  authStatus.appendChild(emailSpan);
  authStatus.appendChild(document.createTextNode(" · "));
  authStatus.appendChild(logoutBtn);
}

/* ---------- [조식 일지] 버튼: 비회원은 로그인 창, 회원은 일지 창 ---------- */
journalBtn.addEventListener("click", () => {
  if (!currentSession) {
    openAuthModal("signin");
  } else {
    openJournalModal();
  }
});

/* ---------- 로그인/회원가입/비밀번호 찾기 모달 ---------- */
function openAuthModal(tab) {
  authMessage.hidden = true;
  switchAuthTab(tab || "signin");
  authModalOverlay.hidden = false;
}

function closeAuthModal() {
  authModalOverlay.hidden = true;
}

authModalClose.addEventListener("click", closeAuthModal);
authModalOverlay.addEventListener("click", (event) => {
  if (event.target === authModalOverlay) closeAuthModal();
});

function switchAuthTab(tab) {
  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.authTab === tab);
  });
  document.querySelectorAll("[data-auth-form]").forEach((form) => {
    form.hidden = form.dataset.authForm !== tab;
  });
  authMessage.hidden = true;
  const titleMap = { signin: "로그인", signup: "회원가입", reset: "비밀번호 찾기" };
  document.getElementById("authModalTitle").textContent = titleMap[tab] || "로그인";
}

document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
  btn.addEventListener("click", () => switchAuthTab(btn.dataset.authTab));
});

function showAuthMessage(text, isError) {
  authMessage.textContent = text;
  authMessage.hidden = false;
  authMessage.classList.toggle("auth-message-error", !!isError);
}

document.querySelector('[data-auth-form="signin"]').addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const email = form.email.value.trim();
  const password = form.password.value;
  const { error } = await signIn(email, password);
  if (error) {
    showAuthMessage(`로그인에 실패했어요: ${error.message}`, true);
    return;
  }
  closeAuthModal();
  form.reset();
  toast("로그인했어요.");
});

document.querySelector('[data-auth-form="signup"]').addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const email = form.email.value.trim();
  const password = form.password.value;
  const { error } = await signUp(email, password);
  if (error) {
    showAuthMessage(`회원가입에 실패했어요: ${error.message}`, true);
    return;
  }
  showAuthMessage("확인 메일을 보냈어요. 메일함을 확인한 뒤 로그인해 주세요.", false);
  form.reset();
});

document.querySelector('[data-auth-form="reset"]').addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.target;
  const email = form.email.value.trim();
  const { error } = await requestPasswordReset(email);
  if (error) {
    showAuthMessage(`메일 전송에 실패했어요: ${error.message}`, true);
    return;
  }
  showAuthMessage("재설정 메일을 보냈어요. 메일함을 확인해 주세요.", false);
  form.reset();
});

/* ---------- 조식 일지 작성 + 대시보드 모달 ---------- */
function openJournalModal() {
  switchJournalTab("dashboard"); // 수련은 자동으로 기록되므로 대시보드를 먼저 보여준다
  prefillJournalForm();
  journalModalOverlay.hidden = false;
}

function closeJournalModal() {
  journalModalOverlay.hidden = true;
}

journalModalClose.addEventListener("click", closeJournalModal);
journalModalOverlay.addEventListener("click", (event) => {
  if (event.target === journalModalOverlay) closeJournalModal();
});

function switchJournalTab(tab) {
  document.querySelectorAll("[data-journal-tab]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.journalTab === tab);
  });
  document.querySelectorAll("[data-journal-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.journalPanel !== tab;
  });
  if (tab === "dashboard") refreshDashboard();
}

document.querySelectorAll("[data-journal-tab]").forEach((btn) => {
  btn.addEventListener("click", () => switchJournalTab(btn.dataset.journalTab));
});

function todayDateString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/* 24시간 형식 HH:MM (예: 06:30, 18:20) */
function nowTimeString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/* 호흡 화면에서 설정한 값을 그대로 가져와 보여준다(3장 데이터 모델) */
function prefillJournalForm() {
  journalFormMessage.hidden = true;
  journalDateInput.value = todayDateString();
  journalTimeInput.value = nowTimeString();
  journalMemoInput.value = "";
  const s = window.danjeonSettings || {};
  journalSettingsSummary.textContent =
    `호흡 ${s.breathStart}초 → 목표 ${s.breathTarget}초 · 총 수련 시간 ${s.totalMinutes}분`;
}

journalForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!currentSession) return;
  const s = window.danjeonSettings || {};
  const { error } = await supabase.from("journal_entries").insert({
    user_id: currentSession.user.id,
    practice_date: journalDateInput.value,
    practice_time: journalTimeInput.value,
    breath_start: s.breathStart,
    breath_target: s.breathTarget,
    total_minutes: s.totalMinutes,
    memo: journalMemoInput.value.trim() || null,
  });
  if (error) {
    journalFormMessage.textContent = `저장에 실패했어요: ${error.message}`;
    journalFormMessage.classList.add("auth-message-error");
    journalFormMessage.hidden = false;
    return;
  }
  journalFormMessage.classList.remove("auth-message-error");
  journalFormMessage.textContent = "일지를 저장했어요.";
  journalFormMessage.hidden = false;
  journalMemoInput.value = "";
  toast("조식 일지를 저장했어요.");
});

/* ---------- 대시보드: 주간/월간/총 집계 + 추세 그래프 + 일지 목록 ---------- */
function parseLocalDate(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // 월요일 = 0
  d.setDate(d.getDate() - day);
  return d;
}

function startOfMonth(date) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

/* 자동 기록은 실제로 수련한 시간, 직접 쓴 일지는 적어 둔 계획 시간으로 센다 */
function practicedMinutes(entry) {
  return entry.actual_seconds == null ? entry.total_minutes : Math.floor(entry.actual_seconds / 60);
}

/* 소감을 저장하거나 밀린 기록이 올라가면 열려 있는 대시보드를 새로 그린다 */
onPracticeSaved(() => {
  const panel = document.querySelector('[data-journal-panel="dashboard"]');
  if (!journalModalOverlay.hidden && !panel.hidden) setTimeout(refreshDashboard, 0);
});

async function refreshDashboard() {
  if (!currentSession) return;
  await flushPracticeQueue(); // 기기에 남은 기록이 있으면 먼저 올린다
  if (!currentSession) return;
  const { data, error } = await supabase
    .from("journal_entries")
    .select("*")
    .eq("user_id", currentSession.user.id)
    .order("practice_date", { ascending: false })
    .order("practice_time", { ascending: false });

  if (error) {
    toast(`일지를 불러오지 못했어요: ${error.message}`, 4000);
    return;
  }

  renderSummary(data);
  renderChart(data);
  renderList(data);
}

function renderSummary(entries) {
  const now = new Date();
  const weekStart = startOfWeek(now);
  const monthStart = startOfMonth(now);

  let weekSum = 0;
  let monthSum = 0;
  let totalSum = 0;

  entries.forEach((entry) => {
    const date = parseLocalDate(entry.practice_date);
    const minutes = practicedMinutes(entry);
    totalSum += minutes;
    if (date >= weekStart) weekSum += minutes;
    if (date >= monthStart) monthSum += minutes;
  });

  sumWeekEl.textContent = `${weekSum}분`;
  sumMonthEl.textContent = `${monthSum}분`;
  sumTotalEl.textContent = `${totalSum}분`;
}

function renderChart(entries) {
  if (typeof window.Chart === "undefined") return;

  /* 날짜별로 합산한 뒤 날짜 오름차순으로 정렬해 추세를 보여준다 */
  const byDate = new Map();
  entries.forEach((entry) => {
    byDate.set(entry.practice_date, (byDate.get(entry.practice_date) || 0) + practicedMinutes(entry));
  });
  const sortedDates = Array.from(byDate.keys()).sort();
  const labels = sortedDates;
  const values = sortedDates.map((d) => byDate.get(d));

  if (journalChart) {
    journalChart.data.labels = labels;
    journalChart.data.datasets[0].data = values;
    journalChart.update();
    return;
  }

  journalChart = new window.Chart(journalChartCanvas, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "수련 시간(분)",
          data: values,
          borderColor: "#1c2a5e",
          backgroundColor: "rgba(28, 42, 94, 0.15)",
          tension: 0.25,
          fill: true,
          pointRadius: 3,
        },
      ],
    },
    options: {
      responsive: true,
      scales: {
        y: { beginAtZero: true },
      },
      plugins: {
        legend: { display: false },
      },
    },
  });
}

function renderList(entries) {
  journalListEl.innerHTML = "";
  if (entries.length === 0) {
    const li = document.createElement("li");
    li.className = "journal-list-empty";
    li.textContent = "아직 기록된 일지가 없어요.";
    journalListEl.appendChild(li);
    return;
  }
  entries.forEach((entry) => {
    const li = document.createElement("li");
    li.className = "journal-list-item";
    const header = document.createElement("div");
    header.className = "journal-list-header";
    const timeLabel = entry.practice_time ? ` ${entry.practice_time.slice(0, 5)}` : "";
    header.textContent = `${entry.practice_date}${timeLabel} · 호흡 ${entry.breath_start}→${entry.breath_target}초 · ${practicedMinutes(entry)}분`;
    li.appendChild(header);
    if (entry.actual_seconds != null) {
      const facts = document.createElement("div");
      facts.className = "journal-list-facts";
      facts.textContent =
        `${entry.completed ? "완주" : `${entry.total_minutes}분 가운데 멈춤`} · ` +
        `${entry.reached_seconds}초 도달, ${formatDuration(entry.held_seconds)} 유지 · 호흡 ${entry.breath_count}번`;
      li.appendChild(facts);
    }
    const feelings = [
      entry.mind_before && `수련 전 ${entry.mind_before}`,
      entry.mind_after && `수련 후 ${entry.mind_after}`,
      entry.focus && `집중도 ${entry.focus}`,
      ...(entry.body_feelings || []),
    ].filter(Boolean);
    if (feelings.length) {
      const line = document.createElement("div");
      line.className = "journal-list-facts";
      line.textContent = feelings.join(", ");
      li.appendChild(line);
    }
    if (entry.memo) {
      const memo = document.createElement("div");
      memo.className = "journal-list-memo";
      memo.textContent = entry.memo;
      li.appendChild(memo);
    }
    /* 소감 항목이 DB에 추가된 뒤에만 고칠 수 있다(9-4) */
    if ("mind_after" in entry) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "link-btn journal-list-edit";
      btn.textContent = entry.memo || feelings.length ? "소감 고치기" : "소감 쓰기";
      btn.addEventListener("click", () => openPracticeNotes(entry));
      li.appendChild(btn);
    }
    journalListEl.appendChild(li);
  });
}
