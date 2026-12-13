const config = window.CHAT_CONFIG || {};
const hasSupabaseConfig = Boolean(config.supabaseUrl && config.supabasePublishableKey);

const els = {
  roomTitle: document.querySelector("#roomTitle"),
  connectionStatus: document.querySelector("#connectionStatus"),
  copyInviteButton: document.querySelector("#copyInviteButton"),
  membersButton: document.querySelector("#membersButton"),
  settingsButton: document.querySelector("#settingsButton"),
  logoutButton: document.querySelector("#logoutButton"),
  demoBanner: document.querySelector("#demoBanner"),
  errorBanner: document.querySelector("#errorBanner"),
  setupView: document.querySelector("#setupView"),
  setupHeading: document.querySelector("#setupHeading"),
  setupDescription: document.querySelector("#setupDescription"),
  setupForm: document.querySelector("#setupForm"),
  setupSubmitButton: document.querySelector("#setupSubmitButton"),
  roomNameField: document.querySelector("#roomNameField"),
  roomNameInput: document.querySelector("#roomNameInput"),
  displayNameInput: document.querySelector("#displayNameInput"),
  handleInput: document.querySelector("#handleInput"),
  loginTabButton: document.querySelector("#loginTabButton"),
  signupTabButton: document.querySelector("#signupTabButton"),
  authForm: document.querySelector("#authForm"),
  studentIdInput: document.querySelector("#studentIdInput"),
  passwordInput: document.querySelector("#passwordInput"),
  passwordConfirmField: document.querySelector("#passwordConfirmField"),
  passwordConfirmInput: document.querySelector("#passwordConfirmInput"),
  authSubmitButton: document.querySelector("#authSubmitButton"),
  loggedInBox: document.querySelector("#loggedInBox"),
  loggedInStudentId: document.querySelector("#loggedInStudentId"),
  setupLogoutButton: document.querySelector("#setupLogoutButton"),
  pendingView: document.querySelector("#pendingView"),
  checkApprovalButton: document.querySelector("#checkApprovalButton"),
  pendingLogoutButton: document.querySelector("#pendingLogoutButton"),
  chatView: document.querySelector("#chatView"),
  membersPanel: document.querySelector("#membersPanel"),
  membersList: document.querySelector("#membersList"),
  memberCount: document.querySelector("#memberCount"),
  pendingMembersSection: document.querySelector("#pendingMembersSection"),
  pendingMembersList: document.querySelector("#pendingMembersList"),
  pendingMemberCount: document.querySelector("#pendingMemberCount"),
  messages: document.querySelector("#messages"),
  composer: document.querySelector("#composer"),
  messageInput: document.querySelector("#messageInput"),
  mentionMenu: document.querySelector("#mentionMenu"),
  sendButton: document.querySelector("#sendButton"),
  settingsDialog: document.querySelector("#settingsDialog"),
  settingsDisplayName: document.querySelector("#settingsDisplayName"),
  settingsHandle: document.querySelector("#settingsHandle"),
  saveProfileButton: document.querySelector("#saveProfileButton"),
  notificationButton: document.querySelector("#notificationButton"),
  settingsAccountText: document.querySelector("#settingsAccountText"),
  settingsLogoutButton: document.querySelector("#settingsLogoutButton"),
  adminSection: document.querySelector("#adminSection"),
  claimAdminSection: document.querySelector("#claimAdminSection"),
  rotateInviteButton: document.querySelector("#rotateInviteButton"),
  adminTokenOutput: document.querySelector("#adminTokenOutput"),
  claimAdminInput: document.querySelector("#claimAdminInput"),
  claimAdminButton: document.querySelector("#claimAdminButton"),
  toast: document.querySelector("#toast")
};

const state = {
  mode: hasSupabaseConfig ? "supabase" : "demo",
  supabase: null,
  userId: null,
  studentId: null,
  authMode: "login",
  roomId: null,
  roomName: "クラスチャット",
  inviteToken: null,
  adminToken: null,
  profile: loadJson("classChatProfile", { displayName: "", handle: "" }),
  members: [],
  messages: [],
  mentionCandidates: [],
  mentionIndex: 0,
  mentionRange: null,
  unreadMentions: 0,
  heartbeatTimer: null,
  realtimeRoomId: null
};

function loadJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback;
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function randomToken(bytes = 32) {
  const array = new Uint8Array(bytes);
  crypto.getRandomValues(array);
  return btoa(String.fromCharCode(...array))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function parseInvite() {
  const params = new URLSearchParams(location.hash.replace(/^#/, ""));
  return {
    roomId: params.get("room"),
    inviteToken: params.get("key")
  };
}

function setInviteHash() {
  const params = new URLSearchParams({ room: state.roomId, key: state.inviteToken });
  history.replaceState(null, "", `${location.pathname}${location.search}#${params}`);
}

function inviteUrl() {
  const params = new URLSearchParams({ room: state.roomId, key: state.inviteToken });
  return `${location.origin}${location.pathname}#${params}`;
}

function normalizeHandle(value) {
  return value.trim().replace(/^@/, "").toLowerCase();
}

function validateProfile(displayName, handle) {
  if (!displayName.trim()) throw new Error("表示名を入力してください。");
  if (!/^[a-z0-9_]{2,20}$/.test(handle)) {
    throw new Error("メンション用IDは半角英数字と _ で2〜20文字にしてください。");
  }
}

function showError(error) {
  const message = friendlyError(error);
  els.errorBanner.textContent = message;
  els.errorBanner.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function clearError() {
  els.errorBanner.hidden = true;
  els.errorBanner.textContent = "";
}

function friendlyError(error) {
  const message = error?.message || String(error || "エラーが発生しました。");
  if (message.includes("duplicate key") || message.includes("members_room_handle_unique")) {
    return "そのメンション用IDは、すでに別の人が使っています。別のIDにしてください。";
  }
  if (message.includes("invalid invite")) {
    return "招待リンクが正しくないか、変更されています。新しいリンクをもらってください。";
  }
  if (message.includes("banned")) {
    return "この部屋への参加が停止されています。";
  }
  if (message.includes("Invalid login credentials")) {
    return "生徒IDまたはパスワードが違います。はじめて使う場合は「はじめて使う」から登録してください。";
  }
  if (message.includes("User already registered")) {
    return "この生徒IDは登録済みです。「ログイン」から入ってください。";
  }
  if (message.includes("Email not confirmed")) {
    return "メール確認が終わっていません。管理者に、SupabaseのConfirm email設定を確認してもらってください。";
  }
  if (message.includes("only school email")) {
    return "生徒IDは7桁の数字で入力してください。";
  }
  if (message.includes("rate limit")) {
    return "短い時間に投稿しすぎています。少し待ってください。";
  }
  return message;
}

let toastTimer;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

async function copyText(text, successMessage) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }
  showToast(successMessage);
}

function currentMember() {
  return state.members.find((member) => member.user_id === state.userId);
}

function isAdmin() {
  return Boolean(currentMember()?.is_admin);
}

function memberOnline(member) {
  return Date.now() - new Date(member.last_seen).getTime() < 90_000;
}

function initial(name) {
  return [...(name || "?").trim()][0]?.toUpperCase() || "?";
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  }[char]));
}

function renderMessageBody(message) {
  if (message.deleted_at) return "削除されたメッセージ";
  const handles = new Set(
    state.members.filter((member) => member.approved !== false).map((member) => member.handle)
  );
  return escapeHtml(message.body).replace(/@([a-zA-Z0-9_]{2,20})/g, (whole, rawHandle) => {
    const handle = rawHandle.toLowerCase();
    return handles.has(handle) ? `<span class="mention">@${handle}</span>` : whole;
  });
}

function formatTime(value) {
  const date = new Date(value);
  return new Intl.DateTimeFormat("ja-JP", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function renderMembers() {
  const approvedMembers = state.members.filter((member) => member.approved !== false);
  const pendingMembers = state.members.filter((member) => member.approved === false);
  const sorted = [...approvedMembers].sort((a, b) => {
    if (a.is_admin !== b.is_admin) return a.is_admin ? -1 : 1;
    if (memberOnline(a) !== memberOnline(b)) return memberOnline(a) ? -1 : 1;
    return a.display_name.localeCompare(b.display_name, "ja");
  });

  els.memberCount.textContent = `${sorted.length}人`;
  els.membersList.replaceChildren(...sorted.map((member) => {
    const li = document.createElement("li");
    const row = document.createElement("div");
    row.className = "member-button";
    row.setAttribute("role", "button");
    row.tabIndex = 0;
    row.title = `@${member.handle} をメンション`;
    row.innerHTML = `
      <span class="avatar ${memberOnline(member) ? "online" : ""}">${escapeHtml(initial(member.display_name))}</span>
      <span class="member-meta">
        <strong>${escapeHtml(member.display_name)}${member.user_id === state.userId ? "（自分）" : ""}</strong>
        <span>@${escapeHtml(member.handle)}${member.student_id ? `・ID ${escapeHtml(member.student_id)}` : ""}${memberOnline(member) ? "・オンライン" : ""}</span>
      </span>
      ${member.is_admin ? '<span class="admin-badge">管理者</span>' : ""}
    `;
    const mention = () => insertMention(member.handle);
    row.addEventListener("click", mention);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        mention();
      }
    });

    if (isAdmin() && member.user_id !== state.userId && state.mode === "supabase") {
      const ban = document.createElement("button");
      ban.className = "ban-button";
      ban.type = "button";
      ban.textContent = "停止";
      ban.title = `${member.display_name}さんの参加を停止`;
      ban.addEventListener("click", async (event) => {
        event.stopPropagation();
        if (!confirm(`${member.display_name}さんの参加を停止しますか？`)) return;
        try {
          const { error } = await state.supabase.rpc("ban_member", {
            p_room_id: state.roomId,
            p_target_user_id: member.user_id
          });
          if (error) throw error;
          state.members = state.members.filter((item) => item.user_id !== member.user_id);
          renderMembers();
          showToast("参加を停止しました。");
        } catch (error) {
          showError(error);
        }
      });
      row.append(ban);
    }

    li.append(row);
    return li;
  }));

  els.pendingMembersSection.hidden = !isAdmin() || pendingMembers.length === 0;
  els.pendingMemberCount.textContent = `${pendingMembers.length}人`;
  els.pendingMembersList.replaceChildren(...pendingMembers.map((member) => {
    const li = document.createElement("li");
    const row = document.createElement("div");
    row.className = "member-button";
    row.innerHTML = `
      <span class="avatar">${escapeHtml(initial(member.display_name))}</span>
      <span class="member-meta">
        <strong>${escapeHtml(member.display_name)}</strong>
        <span>@${escapeHtml(member.handle)}${member.student_id ? `・ID ${escapeHtml(member.student_id)}` : ""}</span>
      </span>
    `;
    const approve = document.createElement("button");
    approve.className = "approve-button";
    approve.type = "button";
    approve.textContent = "承認";
    approve.addEventListener("click", async () => {
      try {
        const { error } = await state.supabase.rpc("approve_member", {
          p_room_id: state.roomId,
          p_target_user_id: member.user_id
        });
        if (error) throw error;
        member.approved = true;
        renderMembers();
        showToast(`${member.display_name}さんを承認しました。`);
      } catch (error) {
        showError(error);
      }
    });
    const reject = document.createElement("button");
    reject.className = "ban-button";
    reject.type = "button";
    reject.textContent = "拒否";
    reject.addEventListener("click", async () => {
      if (!confirm(`${member.display_name}さんの参加を拒否しますか？`)) return;
      try {
        const { error } = await state.supabase.rpc("ban_member", {
          p_room_id: state.roomId,
          p_target_user_id: member.user_id
        });
        if (error) throw error;
        state.members = state.members.filter((item) => item.user_id !== member.user_id);
        renderMembers();
      } catch (error) {
        showError(error);
      }
    });
    row.append(approve, reject);
    li.append(row);
    return li;
  }));
}

function renderMessages({ scroll = false } = {}) {
  const wasNearBottom =
    els.messages.scrollHeight - els.messages.scrollTop - els.messages.clientHeight < 140;

  if (!state.messages.length) {
    els.messages.innerHTML = `
      <div class="empty-state">
        <strong>まだメッセージはありません。</strong><br>
        最初のメッセージを送ってみましょう。<br>
        @を入力すると、相手を選んでメンションできます。
      </div>`;
    return;
  }

  els.messages.replaceChildren(...state.messages.map((message) => {
    const article = document.createElement("article");
    const own = message.user_id === state.userId;
    const mentioned = message.mentions?.includes(state.profile.handle) && !own;
    article.className = `message${own ? " own" : ""}${mentioned ? " mentioned" : ""}`;
    article.innerHTML = `
      <span class="avatar">${escapeHtml(initial(message.display_name))}</span>
      <div>
        <div class="message-head">
          <strong>${escapeHtml(message.display_name)}</strong>
          <span class="handle">@${escapeHtml(message.handle)}</span>
          <time datetime="${escapeHtml(message.created_at)}">${formatTime(message.created_at)}</time>
        </div>
        <div class="message-bubble${message.deleted_at ? " deleted" : ""}">${renderMessageBody(message)}</div>
      </div>
    `;

    if (!message.deleted_at && (own || isAdmin())) {
      const actions = document.createElement("div");
      actions.className = "message-actions";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "削除";
      button.addEventListener("click", () => deleteMessage(message));
      actions.append(button);
      article.lastElementChild.append(actions);
    }
    return article;
  }));

  if (scroll || wasNearBottom) {
    requestAnimationFrame(() => {
      els.messages.scrollTop = els.messages.scrollHeight;
    });
  }
}

function upsertMessage(message, { notify = false } = {}) {
  const index = state.messages.findIndex((item) => item.id === message.id);
  const isNew = index === -1;
  if (isNew) state.messages.push(message);
  else state.messages[index] = message;
  state.messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  renderMessages({ scroll: isNew && message.user_id === state.userId });

  if (notify && isNew && message.user_id !== state.userId &&
      message.mentions?.includes(state.profile.handle)) {
    notifyMention(message);
  }
}

function notifyMention(message) {
  if (document.visibilityState === "visible") {
    showToast(`${message.display_name}さんからメンションされました。`);
    return;
  }
  state.unreadMentions += 1;
  document.title = `(${state.unreadMentions}) ${state.roomName}`;
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(`${message.display_name}さんからメンション`, {
      body: message.body.slice(0, 120),
      tag: `mention-${message.id}`
    });
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    state.unreadMentions = 0;
    document.title = state.roomName || "クラスチャット";
  }
});

function extractMentions(body) {
  const handles = new Set(
    state.members.filter((member) => member.approved !== false).map((member) => member.handle)
  );
  return [...new Set(
    [...body.matchAll(/@([a-zA-Z0-9_]{2,20})/g)]
      .map((match) => match[1].toLowerCase())
      .filter((handle) => handles.has(handle))
  )];
}

async function deleteMessage(message) {
  if (!confirm("このメッセージを削除しますか？")) return;
  try {
    if (state.mode === "demo") {
      upsertMessage({ ...message, body: "", deleted_at: new Date().toISOString() });
      saveDemoMessages();
      return;
    }
    const { error } = await state.supabase.rpc("delete_message", { p_message_id: message.id });
    if (error) throw error;
    upsertMessage({ ...message, body: "", deleted_at: new Date().toISOString() });
  } catch (error) {
    showError(error);
  }
}

function insertMention(handle) {
  const input = els.messageInput;
  const start = input.selectionStart ?? input.value.length;
  const before = input.value.slice(0, start);
  const after = input.value.slice(input.selectionEnd ?? start);
  const needsSpace = before && !/\s$/.test(before);
  const insertion = `${needsSpace ? " " : ""}@${handle} `;
  input.value = before + insertion + after;
  const cursor = before.length + insertion.length;
  input.focus();
  input.setSelectionRange(cursor, cursor);
  autoResizeComposer();
  hideMentionMenu();
}

function updateMentionMenu() {
  const input = els.messageInput;
  const cursor = input.selectionStart ?? input.value.length;
  const beforeCursor = input.value.slice(0, cursor);
  const match = beforeCursor.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
  if (!match) {
    hideMentionMenu();
    return;
  }

  const query = match[1].toLowerCase();
  state.mentionRange = {
    start: cursor - match[1].length - 1,
    end: cursor
  };
  state.mentionCandidates = state.members
    .filter((member) => member.approved !== false)
    .filter((member) =>
      member.handle.includes(query) ||
      member.display_name.toLowerCase().includes(query))
    .slice(0, 8);
  state.mentionIndex = Math.min(state.mentionIndex, Math.max(0, state.mentionCandidates.length - 1));

  if (!state.mentionCandidates.length) {
    hideMentionMenu();
    return;
  }

  els.mentionMenu.replaceChildren(...state.mentionCandidates.map((member, index) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `mention-option${index === state.mentionIndex ? " active" : ""}`;
    button.setAttribute("role", "option");
    button.innerHTML = `
      <span class="avatar ${memberOnline(member) ? "online" : ""}">${escapeHtml(initial(member.display_name))}</span>
      <span><strong>${escapeHtml(member.display_name)}</strong><br><small>@${escapeHtml(member.handle)}</small></span>
    `;
    button.addEventListener("mousedown", (event) => {
      event.preventDefault();
      chooseMention(index);
    });
    return button;
  }));
  els.mentionMenu.hidden = false;
}

function hideMentionMenu() {
  els.mentionMenu.hidden = true;
  state.mentionCandidates = [];
  state.mentionRange = null;
  state.mentionIndex = 0;
}

function chooseMention(index = state.mentionIndex) {
  const member = state.mentionCandidates[index];
  if (!member || !state.mentionRange) return;
  const input = els.messageInput;
  const before = input.value.slice(0, state.mentionRange.start);
  const after = input.value.slice(state.mentionRange.end);
  const insertion = `@${member.handle} `;
  input.value = before + insertion + after;
  const cursor = before.length + insertion.length;
  input.focus();
  input.setSelectionRange(cursor, cursor);
  hideMentionMenu();
  autoResizeComposer();
}

function autoResizeComposer() {
  els.messageInput.style.height = "auto";
  els.messageInput.style.height = `${Math.min(els.messageInput.scrollHeight, 140)}px`;
}

function showChat() {
  els.setupView.hidden = true;
  els.pendingView.hidden = true;
  els.chatView.hidden = false;
  els.copyInviteButton.hidden = false;
  els.membersButton.hidden = false;
  els.settingsButton.hidden = false;
  els.logoutButton.hidden = false;
  els.roomTitle.textContent = state.roomName;
  document.title = state.roomName;
  renderMembers();
  renderMessages({ scroll: true });
  updateSettingsUi();
}

function updateSettingsUi() {
  els.settingsDisplayName.value = state.profile.displayName;
  els.settingsHandle.value = state.profile.handle;
  els.adminSection.hidden = !isAdmin();
  els.claimAdminSection.hidden = isAdmin() || state.mode === "demo";
  els.adminTokenOutput.value = state.adminToken || "";
  els.settingsAccountText.textContent = state.studentId
    ? `生徒ID ${state.studentId}（${state.studentId}@jhs.edu.iwate-u.ac.jp）でログイン中`
    : "";
  els.notificationButton.textContent =
    "Notification" in window && Notification.permission === "granted"
      ? "メンション通知は許可済みです"
      : "メンション通知を許可する";
}

async function ensureSupabase() {
  if (state.supabase) return state.supabase;
  const { createClient } = await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  state.supabase = createClient(config.supabaseUrl, config.supabasePublishableKey);
  return state.supabase;
}

const SCHOOL_EMAIL_DOMAIN = "jhs.edu.iwate-u.ac.jp";

function schoolEmail(studentId) {
  return `${studentId}@${SCHOOL_EMAIL_DOMAIN}`;
}

function studentIdFromEmail(email) {
  const match = (email || "").match(/^([0-9]{7})@jhs\.edu\.iwate-u\.ac\.jp$/i);
  return match ? match[1] : null;
}

function setAuthMode(mode) {
  state.authMode = mode;
  const signup = mode === "signup";
  els.loginTabButton.classList.toggle("active", !signup);
  els.signupTabButton.classList.toggle("active", signup);
  els.passwordConfirmField.hidden = !signup;
  els.passwordConfirmInput.required = signup;
  els.passwordInput.autocomplete = signup ? "new-password" : "current-password";
  els.authSubmitButton.textContent = signup ? "登録してログインする" : "ログインする";
}

function updateAuthUi() {
  const loggedIn = Boolean(state.userId && state.studentId);
  els.authForm.hidden = loggedIn;
  els.loggedInBox.hidden = !loggedIn;
  els.loggedInStudentId.textContent = loggedIn ? `生徒ID ${state.studentId}` : "";
  els.setupForm.classList.toggle("locked", !loggedIn);
  els.setupSubmitButton.disabled = !loggedIn;
  els.logoutButton.hidden = !loggedIn || els.chatView.hidden;
  if (loggedIn) els.studentIdInput.value = state.studentId;
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function handleAuth(event) {
  event.preventDefault();
  clearError();
  const studentId = els.studentIdInput.value.trim();
  const password = els.passwordInput.value;
  const signup = state.authMode === "signup";

  els.authSubmitButton.disabled = true;
  els.authSubmitButton.textContent = signup ? "登録中…" : "ログイン中…";
  try {
    if (!/^[0-9]{7}$/.test(studentId)) {
      throw new Error("生徒IDは7桁の数字で入力してください。");
    }
    if (password.length < 8) {
      throw new Error("パスワードは8文字以上にしてください。");
    }
    if (signup && password !== els.passwordConfirmInput.value) {
      throw new Error("確認用パスワードが一致しません。");
    }

    if (state.mode === "demo") {
      const accounts = loadJson("classChatDemoAccounts", {});
      if (signup) {
        if (accounts[studentId]) throw new Error("User already registered");
        const salt = randomToken(16);
        accounts[studentId] = {
          userId: crypto.randomUUID(),
          salt,
          passwordHash: await sha256Hex(`${salt}:${password}`)
        };
        saveJson("classChatDemoAccounts", accounts);
      }
      const account = accounts[studentId];
      if (!account || account.passwordHash !== await sha256Hex(`${account.salt}:${password}`)) {
        throw new Error("Invalid login credentials");
      }
      state.userId = account.userId;
      state.studentId = studentId;
      localStorage.setItem("classChatDemoStudentId", studentId);
    } else {
      const supabase = await ensureSupabase();
      const email = schoolEmail(studentId);
      const result = signup
        ? await supabase.auth.signUp({
            email,
            password,
            options: { data: { student_id: studentId } }
          })
        : await supabase.auth.signInWithPassword({ email, password });
      if (result.error) throw result.error;
      if (!result.data.session || !result.data.user) {
        throw new Error(
          signup
            ? "登録はできましたが、メール確認が必要な設定になっています。管理者にSupabaseのConfirm emailをオフにしてもらってください。"
            : "Invalid login credentials"
        );
      }
      state.userId = result.data.user.id;
      state.studentId = studentIdFromEmail(result.data.user.email) || studentId;
    }

    els.passwordInput.value = "";
    els.passwordConfirmInput.value = "";
    updateAuthUi();
    showToast(signup ? "登録してログインしました。" : "ログインしました。");
  } catch (error) {
    showError(error);
  } finally {
    els.authSubmitButton.disabled = false;
    setAuthMode(state.authMode);
  }
}

async function restoreSession() {
  if (state.mode === "demo") {
    const studentId = localStorage.getItem("classChatDemoStudentId");
    const account = studentId ? loadJson("classChatDemoAccounts", {})[studentId] : null;
    if (account) {
      state.userId = account.userId;
      state.studentId = studentId;
    }
    updateAuthUi();
    return;
  }

  try {
    const supabase = await ensureSupabase();
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    const user = data.session?.user;
    if (user) {
      state.userId = user.id;
      state.studentId = studentIdFromEmail(user.email);
      if (!state.studentId) {
        await supabase.auth.signOut();
        state.userId = null;
        throw new Error("only school email accounts can use this chat");
      }
    }
  } catch (error) {
    showError(error);
  }
  updateAuthUi();
}

async function handleLogout() {
  clearError();
  try {
    if (state.mode === "supabase" && state.supabase) {
      await state.supabase.removeAllChannels();
      const { error } = await state.supabase.auth.signOut();
      if (error) throw error;
    }
  } catch (error) {
    showError(error);
    return;
  }

  clearInterval(state.heartbeatTimer);
  localStorage.removeItem("classChatDemoStudentId");
  state.userId = null;
  state.studentId = null;
  state.roomId = null;
  state.inviteToken = null;
  state.adminToken = null;
  state.members = [];
  state.messages = [];
  state.realtimeRoomId = null;
  els.chatView.hidden = true;
  els.pendingView.hidden = true;
  els.setupView.hidden = false;
  els.copyInviteButton.hidden = true;
  els.membersButton.hidden = true;
  els.settingsButton.hidden = true;
  els.logoutButton.hidden = true;
  els.roomTitle.textContent = "クラスチャット";
  els.connectionStatus.textContent = state.mode === "demo" ? "お試しモード" : "リンク限定";
  document.title = "クラスチャット";
  if (els.settingsDialog.open) els.settingsDialog.close();
  updateAuthUi();
  showToast("ログアウトしました。");
}

async function loadRoomData() {
  const supabase = state.supabase;
  const [{ data: room, error: roomError }, { data: members, error: membersError },
         { data: messages, error: messagesError }] = await Promise.all([
    supabase.from("rooms").select("id,name").eq("id", state.roomId).single(),
    supabase.from("members")
      .select("room_id,user_id,student_id,display_name,handle,is_admin,approved,last_seen,joined_at")
      .eq("room_id", state.roomId)
      .eq("banned", false),
    supabase.from("messages")
      .select("id,room_id,user_id,display_name,handle,body,mentions,created_at,deleted_at")
      .eq("room_id", state.roomId)
      .order("created_at", { ascending: false })
      .limit(100)
  ]);
  if (roomError) throw roomError;
  if (membersError) throw membersError;
  if (messagesError) throw messagesError;

  state.roomName = room.name;
  state.members = members;
  state.messages = [...messages].reverse();
}

function subscribeRealtime() {
  if (state.realtimeRoomId === state.roomId) return;
  state.realtimeRoomId = state.roomId;
  const supabase = state.supabase;
  supabase
    .channel(`room:${state.roomId}`)
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "messages",
      filter: `room_id=eq.${state.roomId}`
    }, (payload) => {
      if (payload.new?.id) upsertMessage(payload.new, { notify: payload.eventType === "INSERT" });
    })
    .on("postgres_changes", {
      event: "*",
      schema: "public",
      table: "members",
      filter: `room_id=eq.${state.roomId}`
    }, async () => {
      const { data, error } = await supabase
        .from("members")
        .select("room_id,user_id,student_id,display_name,handle,is_admin,approved,last_seen,joined_at")
        .eq("room_id", state.roomId)
        .eq("banned", false);
      if (!error) {
        const wasPending = currentMember()?.approved === false;
        state.members = data;
        if (wasPending && currentMember()?.approved !== false) {
          await loadRoomData();
          showChat();
          showToast("承認されました。チャットに参加できます。");
          return;
        }
        renderMembers();
        renderMessages();
        updateSettingsUi();
      }
    })
    .subscribe((status) => {
      els.connectionStatus.textContent =
        status === "SUBSCRIBED" ? "リンク限定・接続中" : "接続を確認中…";
    });

  clearInterval(state.heartbeatTimer);
  const heartbeat = async () => {
    await supabase.from("members")
      .update({ last_seen: new Date().toISOString() })
      .eq("room_id", state.roomId)
      .eq("user_id", state.userId);
  };
  heartbeat();
  state.heartbeatTimer = setInterval(heartbeat, 30_000);
}

async function enterSupabaseRoom({ create, roomName }) {
  const supabase = await ensureSupabase();
  if (create) {
    state.inviteToken = randomToken();
    state.adminToken = randomToken();
    const { data: roomId, error } = await supabase.rpc("create_room", {
      p_room_name: roomName,
      p_invite_token: state.inviteToken,
      p_admin_token: state.adminToken,
      p_display_name: state.profile.displayName,
      p_handle: state.profile.handle
    });
    if (error) throw error;
    state.roomId = roomId;
    localStorage.setItem(`classChatAdminToken:${state.roomId}`, state.adminToken);
    setInviteHash();
  } else {
    const { data: joinStatus, error } = await supabase.rpc("join_room", {
      p_room_id: state.roomId,
      p_invite_token: state.inviteToken,
      p_display_name: state.profile.displayName,
      p_handle: state.profile.handle
    });
    if (error) throw error;
    state.adminToken = localStorage.getItem(`classChatAdminToken:${state.roomId}`) || null;
    if (joinStatus === "pending") {
      els.setupView.hidden = true;
      els.chatView.hidden = true;
      els.pendingView.hidden = false;
      els.logoutButton.hidden = false;
      els.connectionStatus.textContent = "参加承認待ち";
      subscribeRealtime();
      return;
    }
  }

  await loadRoomData();
  showChat();
  subscribeRealtime();
  if (create) {
    await copyText(inviteUrl(), "招待リンクをコピーしました。");
    showToast("部屋を作りました。招待リンクをクラスの人に送ってください。");
  }
}

function demoStorageKey() {
  return `classChatDemoMessages:${state.roomId}`;
}

function saveDemoMessages() {
  saveJson(demoStorageKey(), state.messages);
}

function enterDemoRoom({ create, roomName }) {
  if (create) {
    state.roomId = crypto.randomUUID();
    state.inviteToken = randomToken();
    state.adminToken = randomToken();
    state.roomName = roomName;
    setInviteHash();
  } else {
    state.roomName = loadJson(`classChatDemoRoom:${state.roomId}`, { name: "クラスチャット" }).name;
  }
  saveJson(`classChatDemoRoom:${state.roomId}`, { name: state.roomName });
  state.members = [{
    room_id: state.roomId,
    user_id: state.userId,
    student_id: state.studentId,
    display_name: state.profile.displayName,
    handle: state.profile.handle,
    is_admin: create,
    approved: true,
    last_seen: new Date().toISOString(),
    joined_at: new Date().toISOString()
  }];
  state.messages = loadJson(demoStorageKey(), []);
  els.connectionStatus.textContent = "お試しモード";
  showChat();
}

async function handleSetup(event) {
  event.preventDefault();
  clearError();
  const invite = parseInvite();
  const create = !invite.roomId;
  const roomName = els.roomNameInput.value.trim() || "クラスチャット";
  state.profile = {
    displayName: els.displayNameInput.value.trim(),
    handle: normalizeHandle(els.handleInput.value)
  };

  els.setupSubmitButton.disabled = true;
  els.setupSubmitButton.textContent = create ? "作成中…" : "参加中…";
  try {
    if (!state.userId || !state.studentId) {
      throw new Error("先に生徒IDとパスワードでログインしてください。");
    }
    validateProfile(state.profile.displayName, state.profile.handle);
    saveJson("classChatProfile", state.profile);
    if (!create) {
      state.roomId = invite.roomId;
      state.inviteToken = invite.inviteToken;
      if (!state.inviteToken) throw new Error("招待リンクが不完全です。");
    }
    if (state.mode === "supabase") await enterSupabaseRoom({ create, roomName });
    else enterDemoRoom({ create, roomName });
  } catch (error) {
    showError(error);
  } finally {
    els.setupSubmitButton.textContent = create ? "部屋を作る" : "チャットに参加する";
    updateAuthUi();
  }
}

async function sendMessage(event) {
  event.preventDefault();
  const body = els.messageInput.value.trim();
  if (!body) return;
  clearError();
  els.sendButton.disabled = true;
  try {
    const mentions = extractMentions(body);
    if (state.mode === "demo") {
      upsertMessage({
        id: crypto.randomUUID(),
        room_id: state.roomId,
        user_id: state.userId,
        display_name: state.profile.displayName,
        handle: state.profile.handle,
        body,
        mentions,
        created_at: new Date().toISOString(),
        deleted_at: null
      });
      saveDemoMessages();
    } else {
      const { data, error } = await state.supabase
        .from("messages")
        .insert({
          room_id: state.roomId,
          user_id: state.userId,
          display_name: state.profile.displayName,
          handle: state.profile.handle,
          body,
          mentions
        })
        .select()
        .single();
      if (error) throw error;
      upsertMessage(data);
    }
    els.messageInput.value = "";
    hideMentionMenu();
    autoResizeComposer();
    els.messageInput.focus();
  } catch (error) {
    showError(error);
  } finally {
    els.sendButton.disabled = false;
  }
}

function initSetup() {
  const invite = parseInvite();
  els.demoBanner.hidden = state.mode !== "demo";
  els.connectionStatus.textContent =
    state.mode === "demo" ? "お試しモード" : "リンク限定";
  els.displayNameInput.value = state.profile.displayName || "";
  els.handleInput.value = state.profile.handle || "";

  if (invite.roomId) {
    els.setupHeading.textContent = "クラスチャットに参加する";
    els.setupDescription.textContent = "招待リンクを確認しました。ログインして、表示名とメンション用IDを入れて参加してください。";
    els.roomNameField.hidden = true;
    els.roomNameInput.required = false;
    els.setupSubmitButton.textContent = "チャットに参加する";
  } else {
    els.roomNameInput.value = "1年B組";
  }
}

els.loginTabButton.addEventListener("click", () => setAuthMode("login"));
els.signupTabButton.addEventListener("click", () => setAuthMode("signup"));
els.authForm.addEventListener("submit", handleAuth);
els.logoutButton.addEventListener("click", handleLogout);
els.setupLogoutButton.addEventListener("click", handleLogout);
els.pendingLogoutButton.addEventListener("click", handleLogout);
els.settingsLogoutButton.addEventListener("click", handleLogout);
els.checkApprovalButton.addEventListener("click", async () => {
  clearError();
  els.checkApprovalButton.disabled = true;
  try {
    await enterSupabaseRoom({ create: false, roomName: state.roomName });
    if (!els.pendingView.hidden) showToast("まだ承認されていません。");
  } catch (error) {
    showError(error);
  } finally {
    els.checkApprovalButton.disabled = false;
  }
});
els.setupForm.addEventListener("submit", handleSetup);
els.composer.addEventListener("submit", sendMessage);
els.messageInput.addEventListener("input", () => {
  autoResizeComposer();
  updateMentionMenu();
});
els.messageInput.addEventListener("click", updateMentionMenu);
els.messageInput.addEventListener("keydown", (event) => {
  if (!els.mentionMenu.hidden && state.mentionCandidates.length) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      state.mentionIndex = (state.mentionIndex + 1) % state.mentionCandidates.length;
      updateMentionMenu();
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      state.mentionIndex =
        (state.mentionIndex - 1 + state.mentionCandidates.length) % state.mentionCandidates.length;
      updateMentionMenu();
      return;
    }
    if (event.key === "Tab" || event.key === "Enter") {
      event.preventDefault();
      chooseMention();
      return;
    }
    if (event.key === "Escape") {
      hideMentionMenu();
      return;
    }
  }
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    els.composer.requestSubmit();
  }
});
els.messageInput.addEventListener("blur", () => setTimeout(hideMentionMenu, 120));

els.copyInviteButton.addEventListener("click", async () => {
  if (state.mode === "demo") {
    showToast("お試しモードのリンクは、他の端末とは同期しません。");
    return;
  }
  await copyText(inviteUrl(), "招待リンクをコピーしました。");
});
els.membersButton.addEventListener("click", () => {
  els.membersPanel.classList.toggle("open");
});
els.settingsButton.addEventListener("click", () => {
  updateSettingsUi();
  els.settingsDialog.showModal();
});

els.saveProfileButton.addEventListener("click", async () => {
  try {
    const displayName = els.settingsDisplayName.value.trim();
    const handle = normalizeHandle(els.settingsHandle.value);
    validateProfile(displayName, handle);
    if (state.mode === "supabase") {
      const { error } = await state.supabase
        .from("members")
        .update({ display_name: displayName, handle, last_seen: new Date().toISOString() })
        .eq("room_id", state.roomId)
        .eq("user_id", state.userId);
      if (error) throw error;
    }
    state.profile = { displayName, handle };
    saveJson("classChatProfile", state.profile);
    const me = currentMember();
    if (me) {
      me.display_name = displayName;
      me.handle = handle;
    }
    renderMembers();
    renderMessages();
    showToast("名前を保存しました。");
  } catch (error) {
    showError(error);
  }
});

els.notificationButton.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    showToast("このブラウザは通知に対応していません。");
    return;
  }
  const permission = await Notification.requestPermission();
  updateSettingsUi();
  showToast(permission === "granted" ? "メンション通知を許可しました。" : "通知は許可されませんでした。");
});

els.rotateInviteButton.addEventListener("click", async () => {
  if (!confirm("招待リンクを変更しますか？古いリンクでは参加できなくなります。")) return;
  try {
    const newToken = randomToken();
    const { error } = await state.supabase.rpc("rotate_invite", {
      p_room_id: state.roomId,
      p_new_invite_token: newToken
    });
    if (error) throw error;
    state.inviteToken = newToken;
    setInviteHash();
    await copyText(inviteUrl(), "新しい招待リンクをコピーしました。");
  } catch (error) {
    showError(error);
  }
});

els.claimAdminButton.addEventListener("click", async () => {
  try {
    const token = els.claimAdminInput.value.trim();
    if (!token) throw new Error("管理者トークンを入力してください。");
    const { error } = await state.supabase.rpc("claim_admin", {
      p_room_id: state.roomId,
      p_admin_token: token
    });
    if (error) throw error;
    state.adminToken = token;
    localStorage.setItem(`classChatAdminToken:${state.roomId}`, token);
    await loadRoomData();
    renderMembers();
    renderMessages();
    updateSettingsUi();
    showToast("管理者になりました。");
  } catch (error) {
    showError(error);
  }
});

initSetup();
setAuthMode("login");
updateAuthUi();
restoreSession();
