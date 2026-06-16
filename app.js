const CONFIG = window.UNUM_WEB_CONFIG || {};
const STORAGE = {
  auth: "unum.web.auth",
  birth: "unum.web.birth",
  font: "unum.web.font"
};

const state = {
  user: null,
  sessionToken: "",
  books: [],
  selectedBook: null,
  readerPage: 0,
  fontScale: localStorage.getItem(STORAGE.font) || "medium",
  birth: JSON.parse(localStorage.getItem(STORAGE.birth) || "null")
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

document.addEventListener("DOMContentLoaded", boot);

function boot() {
  bindEvents();
  loadStoredAuth();
  initKakao();
  applyFontScale(state.fontScale);

  if (state.birth) {
    $("#birthYear").value = state.birth.year;
    $("#birthMonth").value = state.birth.month;
    $("#birthDay").value = state.birth.day;
    renderDaily();
  }

  if (state.user && state.sessionToken) {
    enterApp();
    loadBooks();
  } else {
    showLogin();
  }
}

function bindEvents() {
  $("#kakaoLoginButton").addEventListener("click", loginWithKakao);
  $("#logoutButton").addEventListener("click", logout);
  $("#birthForm").addEventListener("submit", handleBirthSubmit);
  $("#premiumForm").addEventListener("submit", handlePremiumSubmit);
  $("#backToLibrary").addEventListener("click", () => showView("library"));

  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => showView(tab.dataset.view));
  });

  $$(".font-controls button").forEach((button) => {
    button.addEventListener("click", () => {
      applyFontScale(button.dataset.font);
      renderReader();
    });
  });
}

function initKakao() {
  if (!CONFIG.KAKAO_JS_KEY) {
    setLoginStatus("web/config.local.js에 Kakao JavaScript 키를 넣으면 로그인이 활성화됩니다.");
    return;
  }
  if (!window.Kakao) {
    setLoginStatus("Kakao JavaScript SDK를 불러오지 못했습니다.");
    return;
  }
  if (!Kakao.isInitialized()) Kakao.init(CONFIG.KAKAO_JS_KEY);
}

function loadStoredAuth() {
  const saved = JSON.parse(localStorage.getItem(STORAGE.auth) || "null");
  if (!saved?.user || !saved?.sessionToken) return;
  state.user = saved.user;
  state.sessionToken = saved.sessionToken;
}

function saveAuth() {
  localStorage.setItem(STORAGE.auth, JSON.stringify({
    user: state.user,
    sessionToken: state.sessionToken
  }));
}

async function loginWithKakao() {
  if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY || !CONFIG.KAKAO_JS_KEY) {
    setLoginStatus("Supabase/Kakao 웹 설정이 비어 있습니다. web/config.local.js를 확인해주세요.");
    return;
  }
  if (!window.Kakao || !Kakao.Auth?.login) {
    setLoginStatus("Kakao.Auth.login을 사용할 수 없습니다. 로컬 서버에서 다시 열어주세요.");
    return;
  }

  setLoginStatus("카카오 로그인을 여는 중입니다...");
  Kakao.Auth.login({
    success: async (auth) => {
      const accessToken = auth.access_token || Kakao.Auth.getAccessToken();
      await openWebSession(accessToken);
    },
    fail: (error) => setLoginStatus(`카카오 로그인 실패: ${JSON.stringify(error)}`)
  });
}

async function openWebSession(accessToken) {
  setLoginStatus("계정 보안 세션을 만드는 중입니다...");
  const response = await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/web-kakao-session`, {
    method: "POST",
    headers: baseHeaders(false),
    body: JSON.stringify({ accessToken })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    setLoginStatus(`세션 생성 실패: ${body.error || response.status}`);
    return;
  }
  state.user = body.user;
  state.sessionToken = body.sessionToken;
  saveAuth();
  enterApp();
  await loadBooks();
}

function logout() {
  localStorage.removeItem(STORAGE.auth);
  state.user = null;
  state.sessionToken = "";
  state.books = [];
  showLogin();
}

function showLogin() {
  $("#loginGate").classList.remove("hidden");
  $("#appShell").classList.add("hidden");
}

function enterApp() {
  $("#loginGate").classList.add("hidden");
  $("#appShell").classList.remove("hidden");
  $("#userName").textContent = state.user?.displayName || "카카오 사용자";
  $("#userAvatar").src = state.user?.avatarUrl || "./assets/mascot_icon.png";
  showView("home");
}

function showView(name) {
  $$(".view").forEach((view) => view.classList.remove("active"));
  $(`#${name}View`)?.classList.add("active");
  $$(".tab").forEach((tab) => tab.classList.toggle("active", tab.dataset.view === name));
  if (name === "library") renderLibrary();
}

function handleBirthSubmit(event) {
  event.preventDefault();
  const birth = {
    year: $("#birthYear").value.trim(),
    month: $("#birthMonth").value.trim(),
    day: $("#birthDay").value.trim()
  };
  if (!isValidBirth(birth)) {
    $("#dailyResult").innerHTML = `<p class="status-text">생년월일을 다시 확인해주세요.</p>`;
    return;
  }
  state.birth = birth;
  localStorage.setItem(STORAGE.birth, JSON.stringify(birth));
  renderDaily();
}

function renderDaily() {
  if (!state.birth) {
    $("#dailyResult").innerHTML = "";
    return;
  }
  const numbers = calculateNumbers(state.birth);
  const core = dailyCore(numbers);
  const cards = dailyFortunes(numbers, core);
  $("#dailyResult").innerHTML = `
    <section class="core-card">
      <span class="eyebrow">TODAY CORE</span>
      <div class="core-number">${core}</div>
      <h3>오늘의 핵심수</h3>
      <p>${coreMessage(core)}</p>
      <p>운명수 ${numbers.destiny} · 흐름 코드 ${numbers.code}</p>
    </section>
    <section class="fortune-grid">
      ${cards.map(card => `
        <article class="fortune-card" style="background:${card.color}">
          <h3>${card.title}</h3>
          <p>${card.text}</p>
        </article>
      `).join("")}
    </section>
  `;
}

async function handlePremiumSubmit(event) {
  event.preventDefault();
  if (!state.birth) {
    alert("먼저 오늘 화면에서 생년월일을 입력해주세요.");
    showView("home");
    return;
  }
  const topic = $("#premiumTopic").value;
  const concern = $("#premiumConcern").value.trim();
  if (concern.length < 6) {
    alert("고민을 한 문장 이상 적어주세요.");
    return;
  }
  const book = buildBook(topic, concern);
  await saveBook(book);
  state.selectedBook = book;
  state.readerPage = 0;
  renderLibrary();
  showReader(book);
}

function buildBook(topic, concern) {
  const numbers = calculateNumbers(state.birth);
  const year = new Date().getFullYear();
  const topicName = topicLabel(topic);
  const bookType = topic === "compatibility" ? "compatibility" : "personal";
  const best = pickMonth(numbers.destiny + numbers.middle);
  const risky = pickMonth(numbers.early + numbers.late + 4);
  const concernShort = concern.replace(/\s+/g, " ").slice(0, 72);
  const chapters = bookType === "compatibility"
    ? compatibilityChapters(concernShort, numbers)
    : personalChapters(topicName, concernShort, numbers);
  return {
    bookId: `web_${Date.now()}_${Math.random().toString(16).slice(2)}`,
    userId: state.user.id,
    bookType,
    topic,
    coverTitle: bookType === "compatibility" ? "수리 궁합 상담소" : `${year} 수리 ${topicName} 상담소`,
    coverSubtitle: "지금 마음의 흐름을 숫자로 읽어볼게요.",
    summary: chapters[0].highlight,
    destiny: numbers.destiny,
    code: numbers.code,
    bestMonth: `${best}월`,
    riskyMonth: `${risky}월`,
    bestMonthReason: `${best}월에는 마음의 방향을 밖으로 꺼내기 좋습니다. 작은 제안, 약속, 정리부터 시작해보세요.`,
    riskyMonthReason: `${risky}월에는 판단이 빨라질 수 있습니다. 바로 결론 내리기보다 하루 늦춰 확인하는 쪽이 안전합니다.`,
    createdAt: Date.now(),
    chapters
  };
}

function personalChapters(topicName, concern, numbers) {
  return [
    {
      title: "첫 답변",
      ribbon: "Q / A",
      highlight: `"${concern}"라면, 지금은 결론보다 방향 정리가 먼저입니다.`,
      body: [
        `운명수 ${numbers.destiny}의 흐름은 스스로 납득해야 움직이는 쪽에 가깝습니다. 억지로 밀어붙이면 마음이 먼저 닫힐 수 있어요.`,
        `${topicName} 문제에서는 선택지를 줄이는 일이 중요합니다. 하고 싶은 것과 당장 가능한 것을 나눠보세요.`
      ]
    },
    {
      title: "인연이 열리는 시기",
      ribbon: "언제 움직일까",
      highlight: "좋은 시기는 갑자기 오는 게 아니라, 준비된 행동 위에 붙습니다.",
      body: [
        `추천 월에는 작게라도 연락, 신청, 정리 같은 외부 행동을 만들어보세요.`,
        `주의 월에는 감정이 앞서서 말이 세질 수 있으니 중요한 결정은 한 번 더 검토하는 게 좋습니다.`
      ]
    },
    {
      title: "관계를 망치는 습관",
      ribbon: "주의사항",
      highlight: "혼자 결론을 내리고 상대의 반응을 기다리면 흐름이 꼬입니다.",
      body: [
        "확인을 요구하기 전에 내가 원하는 답이 무엇인지 먼저 적어보세요.",
        "상대나 상황을 단정하는 표현보다, 지금 가능한 행동 하나를 정하는 편이 좋습니다."
      ]
    },
    {
      title: "오늘의 처방",
      ribbon: "지금 바로 할 일",
      highlight: "오늘은 큰 결론보다 작은 약속 하나가 더 강합니다.",
      body: [
        "오늘: 고민을 한 줄 질문으로 바꾸기.",
        "이번 주: 관련된 사람이나 일에 작은 접점을 만들기.",
        "이번 달: 반복되는 패턴 하나를 끊는 기준을 세우기."
      ]
    }
  ];
}

function compatibilityChapters(concern, numbers) {
  return [
    {
      title: "관계의 첫 답변",
      ribbon: "Q / A",
      highlight: `"${concern}"라면, 두 사람은 끌림보다 속도 차이를 먼저 봐야 합니다.`,
      body: [
        `관계수 ${numbers.destiny}의 흐름은 서로의 리듬을 맞출 때 힘이 살아납니다.`,
        "서둘러 확답을 얻으려 하면 상대는 부담을 느끼고, 늦추기만 하면 내 마음이 지칠 수 있습니다."
      ]
    },
    {
      title: "서로 끌리는 이유",
      ribbon: "맞닿는 지점",
      highlight: "서로 다른 결을 보완하고 싶어지는 끌림이 있습니다.",
      body: [
        "한쪽은 분위기를 읽고, 다른 한쪽은 결정을 내리는 식으로 역할이 나뉠 수 있어요.",
        "말투와 속도를 맞추면 의외로 빠르게 편안해집니다."
      ]
    },
    {
      title: "엇갈리는 방식",
      ribbon: "주의사항",
      highlight: "감정 확인 속도가 다르면 작은 말도 크게 번질 수 있습니다.",
      body: [
        "답장이 늦거나 표현이 짧을 때 바로 마음이 식었다고 판단하지 마세요.",
        "갈등 후에는 누가 맞는지보다 언제 다시 말할지를 정하는 게 중요합니다."
      ]
    },
    {
      title: "관계를 살리는 습관",
      ribbon: "오래 가려면",
      highlight: "가까워질수록 거리 조절을 예의처럼 다뤄야 합니다.",
      body: [
        "대화법: 감정보다 장면을 먼저 말하기.",
        "거리 조절: 답을 재촉하지 말고 시간을 정해두기.",
        "회복법: 사과와 설명을 분리해서 말하기."
      ]
    }
  ];
}

async function loadBooks() {
  const response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/web_fortune_books?user_id=eq.${encodeURIComponent(state.user.id)}&select=book_json&order=updated_at.desc`, {
    headers: baseHeaders(true)
  });
  if (!response.ok) {
    console.warn(await response.text());
    state.books = [];
    renderLibrary();
    return;
  }
  const rows = await response.json();
  state.books = rows.map(row => row.book_json);
  renderLibrary();
}

async function saveBook(book) {
  const row = {
    book_id: book.bookId,
    user_id: state.user.id,
    book_type: book.bookType,
    cover_title: book.coverTitle,
    book_json: book,
    updated_at: new Date().toISOString()
  };
  const response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/web_fortune_books?on_conflict=book_id`, {
    method: "POST",
    headers: { ...baseHeaders(true), Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([row])
  });
  if (!response.ok) throw new Error(await response.text());
  state.books = [book, ...state.books.filter(saved => saved.bookId !== book.bookId)];
}

async function deleteBook(bookId) {
  const response = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/web_fortune_books?book_id=eq.${encodeURIComponent(bookId)}&user_id=eq.${encodeURIComponent(state.user.id)}`, {
    method: "DELETE",
    headers: baseHeaders(true)
  });
  if (!response.ok) throw new Error(await response.text());
  state.books = state.books.filter(book => book.bookId !== bookId);
  renderLibrary();
}

function renderLibrary() {
  const list = $("#bookList");
  if (!state.books.length) {
    list.innerHTML = `<div class="panel"><h3>아직 저장된 웹 책자가 없어요.</h3><p>프리미엄 탭에서 첫 책자를 만들어보세요.</p></div>`;
    return;
  }
  list.innerHTML = state.books.map(book => `
    <article class="book-card">
      <span class="eyebrow">${book.bookType === "compatibility" ? "MATCH" : "PREMIUM"}</span>
      <h3>${escapeHtml(book.coverTitle)}</h3>
      <p>${escapeHtml(book.summary || book.coverSubtitle)}</p>
      <p>추천 ${book.bestMonth || "-"} · 주의 ${book.riskyMonth || "-"}</p>
      <div class="book-actions">
        <button class="primary-button" data-open="${book.bookId}">읽기</button>
        <button class="ghost-button" data-delete="${book.bookId}">삭제</button>
      </div>
    </article>
  `).join("");
  $$("[data-open]").forEach(button => button.addEventListener("click", () => showReader(findBook(button.dataset.open))));
  $$("[data-delete]").forEach(button => button.addEventListener("click", () => deleteBook(button.dataset.delete)));
}

function showReader(book) {
  if (!book) return;
  state.selectedBook = book;
  state.readerPage = 0;
  renderReader();
  showView("reader");
}

function renderReader() {
  const book = state.selectedBook;
  if (!book) return;
  const pages = [
    { title: book.coverTitle, ribbon: "cover", highlight: book.coverSubtitle, body: [`운명수 ${book.destiny} · 코드 ${book.code}`, book.summary] },
    { title: "목차", ribbon: "toc", highlight: "제목을 따라 한 장씩 읽어보세요.", body: book.chapters.map((chapter, index) => `${index + 1}. ${chapter.title}`) },
    ...book.chapters,
    { title: "추천 월", ribbon: "timing", highlight: `${book.bestMonth}의 흐름`, body: [book.bestMonthReason] },
    { title: "주의 월", ribbon: "caution", highlight: `${book.riskyMonth}의 흐름`, body: [book.riskyMonthReason] }
  ];
  const page = pages[state.readerPage];
  $("#reader").className = `reader font-${state.fontScale}`;
  $("#reader").innerHTML = `
    <span class="eyebrow">${escapeHtml(page.ribbon || "")}</span>
    <h2>${escapeHtml(page.title)}</h2>
    <p class="highlight">${escapeHtml(page.highlight || "")}</p>
    ${(page.body || []).map(text => `<p>${escapeHtml(text)}</p>`).join("")}
    <div class="reader-nav">
      <button class="ghost-button" id="prevPage"${state.readerPage === 0 ? " disabled" : ""}>이전</button>
      <span>${state.readerPage + 1} / ${pages.length}</span>
      <button class="primary-button" id="nextPage"${state.readerPage === pages.length - 1 ? " disabled" : ""}>다음</button>
    </div>
  `;
  $("#prevPage").addEventListener("click", () => {
    state.readerPage = Math.max(0, state.readerPage - 1);
    renderReader();
  });
  $("#nextPage").addEventListener("click", () => {
    state.readerPage = Math.min(pages.length - 1, state.readerPage + 1);
    renderReader();
  });
}

function applyFontScale(scale) {
  state.fontScale = scale;
  localStorage.setItem(STORAGE.font, scale);
  $$(".font-controls button").forEach(button => button.classList.toggle("active", button.dataset.font === scale));
}

function baseHeaders(withSession) {
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${CONFIG.SUPABASE_ANON_KEY}`,
    "Content-Type": "application/json",
    Accept: "application/json"
  };
  if (withSession) headers["x-unum-web-session-token"] = state.sessionToken;
  return headers;
}

function isValidBirth({ year, month, day }) {
  const y = Number(year), m = Number(month), d = Number(day);
  const date = new Date(y, m - 1, d);
  return y >= 1900 && y <= 2100 && date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

function calculateNumbers({ year, month, day }) {
  const digits = `${year}${month.padStart(2, "0")}${day.padStart(2, "0")}`.split("").map(Number);
  const destiny = reduceNumber(digits.reduce((a, b) => a + b, 0));
  const early = reduceNumber(Number(day));
  const middle = reduceNumber(Number(month));
  const late = reduceNumber(String(year).split("").map(Number).reduce((a, b) => a + b, 0));
  return { destiny, early, middle, late, code: `${destiny}${early}${middle}${late}` };
}

function reduceNumber(value) {
  let n = Math.abs(Number(value) || 0);
  while (n > 9) n = String(n).split("").map(Number).reduce((a, b) => a + b, 0);
  return n || 9;
}

function dailyCore(numbers) {
  const now = new Date();
  return reduceNumber(numbers.destiny + numbers.early + numbers.middle + now.getFullYear() + now.getMonth() + 1 + now.getDate());
}

function dailyFortunes(numbers, core) {
  const pool = {
    love: ["마음을 확인하려 애쓰기보다 부드럽게 말을 거는 날입니다.", "작은 관심 표현이 관계의 온도를 올립니다.", "상대의 속도를 존중하면 흐름이 편해집니다."],
    work: ["해야 할 일을 작게 나누면 집중이 살아납니다.", "새 제안보다 정리와 마감에 힘이 붙습니다.", "미뤘던 연락이나 문서 정리에 좋은 날입니다."],
    money: ["큰 지출보다 새는 돈을 막는 감각이 중요합니다.", "충동구매 전 하루만 더 기다려보세요.", "작은 절약이 마음의 안정으로 이어집니다."],
    study: ["반복 학습과 메모가 잘 붙는 날입니다.", "새로운 개념은 예시와 함께 익히면 좋습니다.", "짧은 시간 집중을 여러 번 나누는 편이 맞습니다."],
    self: ["오늘은 스스로를 몰아붙이기보다 기준을 낮춰 시작하세요.", "몸의 리듬을 회복하면 생각도 맑아집니다.", "작은 성취 하나가 자존감을 다시 세웁니다."]
  };
  const colors = ["#ffe4ea", "#e5efff", "#fff1c8", "#e6f7eb", "#eee8ff"];
  return [
    ["연애", "love"],
    ["일", "work"],
    ["돈", "money"],
    ["배움", "study"],
    ["나 자신", "self"]
  ].map(([title, key], index) => ({
    title,
    color: colors[index],
    text: pool[key][(core + numbers[index % 4] + index) % pool[key].length]
  }));
}

function coreMessage(core) {
  return [
    "오늘은 먼저 시작하는 힘이 필요합니다.",
    "속도보다 균형을 잡을 때 흐름이 좋아집니다.",
    "말과 표현이 운을 여는 날입니다.",
    "정리와 기준 세우기가 마음을 지켜줍니다.",
    "변화를 작게 받아들이면 기회가 보입니다.",
    "돌봄과 책임의 경계를 조절하세요.",
    "혼자 생각할 시간이 답을 줍니다.",
    "현실적인 판단과 실행력이 살아납니다.",
    "마무리와 비움이 다음 흐름을 부릅니다."
  ][core - 1];
}

function topicLabel(topic) {
  return { romance: "연애", compatibility: "궁합", career: "일", money: "금전", self: "자기이해" }[topic] || "운세";
}

function pickMonth(seed) {
  return ((seed - 1) % 12) + 1;
}

function findBook(bookId) {
  return state.books.find(book => book.bookId === bookId);
}

function setLoginStatus(message) {
  $("#loginStatus").textContent = message;
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}
