/* 9장: 회원가입/로그인/비밀번호 찾기 + 조식 일지 작성/대시보드 */
import { supabase, onAuthChange, signIn, signUp, signOut, requestPasswordReset } from "./supabase-client.js";
import { flushPracticeQueue, onPracticeSaved } from "./practice-sync.js";
import { renderEntries, resetDashboard } from "./dashboard.js";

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

const journalLoad = document.getElementById("journalLoad");
const journalLoadText = document.getElementById("journalLoadText");
const journalRetry = document.getElementById("journalRetry");

let currentSession = null;
let loadedFor = null; // 화면에 일지가 그려져 있는 회원의 id

/* ---------- 로그인 상태 ---------- */
onAuthChange((session) => {
  currentSession = session;
  renderAuthStatus();
  if (loadedFor && loadedFor !== session?.user.id) {
    loadedFor = null;
    resetDashboard();
  }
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
  prefillJournalForm();
  journalModalOverlay.hidden = false;
  switchJournalTab("dashboard"); // 수련은 자동으로 기록되므로 대시보드를 먼저 보여준다
}

function closeJournalModal() {
  journalModalOverlay.hidden = true;
}

journalModalClose.addEventListener("click", closeJournalModal);
journalModalOverlay.addEventListener("click", (event) => {
  if (event.target === journalModalOverlay) closeJournalModal();
});

let journalTab = "dashboard";

function switchJournalTab(tab) {
  document.querySelectorAll("[data-journal-tab]").forEach((btn) => {
    btn.setAttribute("aria-current", String(btn.dataset.journalTab === tab));
  });
  document.querySelectorAll("[data-journal-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.journalPanel !== tab;
  });
  journalTab = tab;
  journalModalOverlay.querySelector(".journal-view").scrollTop = 0;
  if (tab === "write") journalLoad.hidden = true;
  else refreshDashboard();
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

/* ---------- 대시보드와 지난 일지: 불러오기(그리기는 dashboard.js) ---------- */
/* 소감을 저장하거나 밀린 기록이 올라가면 열려 있는 화면을 새로 그린다 */
onPracticeSaved(() => {
  if (!journalModalOverlay.hidden && journalTab !== "write") setTimeout(refreshDashboard, 0);
});

document.getElementById("showAllEntries").addEventListener("click", () => switchJournalTab("list"));
journalRetry.addEventListener("click", refreshDashboard);

const LOAD_SIZE = 1000; // Supabase가 한 번에 돌려주는 최대 행 수

async function loadEntries(userId) {
  const all = [];
  for (;;) {
    const { data, error } = await supabase
      .from("journal_entries")
      .select("*")
      .eq("user_id", userId)
      .order("practice_date", { ascending: false })
      .order("practice_time", { ascending: false })
      .order("id")
      .range(all.length, all.length + LOAD_SIZE - 1);
    if (error) throw error;
    all.push(...data);
    if (data.length < LOAD_SIZE) return all;
  }
}

/* 아직 불러온 일지가 없을 때만 빈 화면 대신 안내를 보여준다 */
function showLoad(text, canRetry) {
  journalLoadText.textContent = text;
  journalRetry.hidden = !canRetry;
  journalLoad.hidden = false;
  document.querySelectorAll('[data-journal-panel="dashboard"], [data-journal-panel="list"]').forEach((panel) => {
    panel.hidden = true;
  });
}

let refreshCount = 0;

async function refreshDashboard() {
  if (!currentSession) return;
  const userId = currentSession.user.id;
  const turn = ++refreshCount;
  if (loadedFor !== userId) showLoad("일지를 불러오고 있습니다.", false);

  let entries;
  try {
    await flushPracticeQueue(); // 기기에 남은 기록이 있으면 먼저 올린다
    entries = await loadEntries(userId);
  } catch (error) {
    console.warn("[일지] 불러오지 못했습니다.", error.message);
    if (turn !== refreshCount || journalTab === "write") return;
    if (loadedFor === userId) toast("새 일지를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.", 4000);
    else showLoad("일지를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 불러와 주세요.", true);
    return;
  }
  if (turn !== refreshCount || currentSession?.user.id !== userId) return; // 더 새로운 요청이 있거나 회원이 바뀌었다

  renderEntries(entries);
  loadedFor = userId;
  journalLoad.hidden = true;
  document.querySelectorAll("[data-journal-panel]").forEach((panel) => {
    panel.hidden = panel.dataset.journalPanel !== journalTab;
  });
}
