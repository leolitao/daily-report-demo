const reportForm = document.querySelector("#report-form");
const filterForm = document.querySelector("#filter-form");
const memberInput = document.querySelector("#member");
const dateInput = document.querySelector("#date");
const completedInput = document.querySelector("#completed");
const plannedInput = document.querySelector("#planned");
const blockersInput = document.querySelector("#blockers");
const formStatus = document.querySelector("#form-status");
const resetFormButton = document.querySelector("#reset-form");
const filterDateInput = document.querySelector("#filter-date");
const filterMemberInput = document.querySelector("#filter-member");
const filterBlockerSelect = document.querySelector("#filter-blocker");
const listStatus = document.querySelector("#list-status");
const reportList = document.querySelector("#report-list");
const summaryDateInput = document.querySelector("#summary-date");
const refreshSummaryButton = document.querySelector("#refresh-summary");
const copySummaryButton = document.querySelector("#copy-summary");
const copyStatus = document.querySelector("#copy-status");
const summaryPreview = document.querySelector("#summary-preview");

const today = todayLocal();
dateInput.value = today;
summaryDateInput.value = today;

reportForm.addEventListener("submit", (event) => {
  event.preventDefault();
  void submitReport();
});

resetFormButton.addEventListener("click", () => {
  resetForm();
});

filterForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (filterDateInput.value) {
    summaryDateInput.value = filterDateInput.value;
  }
  void loadReports();
  void loadSummary();
});

refreshSummaryButton.addEventListener("click", () => {
  void loadSummary();
});

copySummaryButton.addEventListener("click", () => {
  void copySummary();
});

summaryDateInput.addEventListener("change", () => {
  void loadSummary();
});

void loadReports();
void loadSummary();

function todayLocal() {
  const now = new Date();
  const year = String(now.getFullYear());
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function resetForm() {
  reportForm.reset();
  dateInput.value = todayLocal();
  setStatus(formStatus, "", "");
}

function setStatus(element, message, kind) {
  element.textContent = message;
  element.className = kind ? `status ${kind}` : "status";
}

async function submitReport() {
  const payload = {
    member: memberInput.value,
    date: dateInput.value,
    completed: completedInput.value,
    planned: plannedInput.value,
    blockers: blockersInput.value,
  };

  try {
    const response = await fetch("/api/reports", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await readBody(response);
    if (!response.ok) {
      setStatus(formStatus, errorMessage(body, response.status), "error");
      return;
    }

    const action = response.status === 201 ? "已提交" : "已更新";
    setStatus(
      formStatus,
      `${action}：${body.member} ${body.date}（hasBlocker=${String(body.hasBlocker)}）`,
      "ok",
    );
    if (!filterDateInput.value) {
      summaryDateInput.value = body.date;
    }
    await loadReports();
    await loadSummary();
  } catch (error) {
    setStatus(formStatus, error instanceof Error ? error.message : "提交失败", "error");
  }
}

async function loadReports() {
  const params = new URLSearchParams();
  if (filterDateInput.value) {
    params.set("date", filterDateInput.value);
  }
  if (filterMemberInput.value.trim()) {
    params.set("member", filterMemberInput.value.trim());
  }
  if (filterBlockerSelect.value) {
    params.set("hasBlocker", filterBlockerSelect.value);
  }

  const query = params.toString();
  const url = query.length > 0 ? `/api/reports?${query}` : "/api/reports";

  try {
    const response = await fetch(url);
    const body = await readBody(response);
    if (!response.ok) {
      setStatus(listStatus, errorMessage(body, response.status), "error");
      renderReports([]);
      return;
    }

    const reports = Array.isArray(body.reports) ? body.reports : [];
    setStatus(listStatus, `共 ${reports.length} 条日报`, reports.length === 0 ? "" : "ok");
    renderReports(reports);
  } catch (error) {
    setStatus(listStatus, error instanceof Error ? error.message : "加载失败", "error");
    renderReports([]);
  }
}

async function loadSummary() {
  const date = summaryDateInput.value || todayLocal();
  summaryDateInput.value = date;

  try {
    const response = await fetch(`/api/reports/summary?date=${encodeURIComponent(date)}`);
    const text = await response.text();
    if (!response.ok) {
      let message = `汇总加载失败（${response.status}）`;
      try {
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed.error === "string") {
          message = parsed.error;
        }
      } catch {
        if (text.trim().length > 0) {
          message = text.trim();
        }
      }
      summaryPreview.textContent = "";
      setStatus(copyStatus, message, "error");
      return;
    }

    summaryPreview.textContent = text;
    setStatus(copyStatus, "", "");
  } catch (error) {
    summaryPreview.textContent = "";
    setStatus(copyStatus, error instanceof Error ? error.message : "汇总加载失败", "error");
  }
}

function renderReports(reports) {
  reportList.replaceChildren();
  if (reports.length === 0) {
    const empty = document.createElement("p");
    empty.className = "meta";
    empty.textContent = "没有符合条件的日报。";
    reportList.append(empty);
    return;
  }

  for (const report of reports) {
    reportList.append(createReportCard(report));
  }
}

function createReportCard(report) {
  const card = document.createElement("article");
  card.className = report.hasBlocker ? "report-card has-blocker" : "report-card";
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute(
    "aria-label",
    `编辑 ${report.member} ${report.date} 的日报`,
  );

  const title = document.createElement("h3");
  title.textContent = `${report.member} · ${report.date}`;
  card.append(title);

  const details = document.createElement("dl");
  appendField(details, "今日完成", report.completed);
  appendField(details, "明日计划", report.planned);
  appendField(details, "阻塞项", report.blockers || "（无）", report.hasBlocker);
  appendField(details, "hasBlocker", String(report.hasBlocker), report.hasBlocker);
  appendField(details, "createdAt", report.createdAt);
  appendField(details, "updatedAt", report.updatedAt);
  card.append(details);

  const fill = () => {
    fillForm(report);
  };
  card.addEventListener("click", fill);
  card.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      fill();
    }
  });
  return card;
}

function appendField(list, label, value, highlight = false) {
  const term = document.createElement("dt");
  term.textContent = label;
  const detail = document.createElement("dd");
  detail.textContent = value;
  if (highlight) {
    detail.className = "blocker-text";
  }
  list.append(term, detail);
}

function fillForm(report) {
  memberInput.value = report.member;
  dateInput.value = report.date;
  completedInput.value = report.completed;
  plannedInput.value = report.planned;
  blockersInput.value = report.blockers;
  setStatus(formStatus, `已回填 ${report.member} ${report.date}，可直接编辑后提交。`, "ok");
  memberInput.focus();
}

async function copySummary() {
  const text = summaryPreview.textContent ?? "";
  if (text.trim().length === 0) {
    setStatus(copyStatus, "没有可复制的汇总内容", "error");
    return;
  }

  try {
    await writeClipboard(text);
    setStatus(copyStatus, "已复制", "ok");
  } catch (error) {
    setStatus(copyStatus, error instanceof Error ? error.message : "复制失败", "error");
  }
}

async function writeClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Fall through to execCommand when clipboard permission is denied.
    }
  }

  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.left = "-9999px";
  document.body.append(area);
  area.select();
  const copied = document.execCommand("copy");
  area.remove();
  if (!copied) {
    throw new Error("复制失败");
  }
}

async function readBody(response) {
  const text = await response.text();
  if (text.trim().length === 0) {
    return {};
  }
  try {
    return JSON.parse(text);
  } catch {
    return { error: text };
  }
}

function errorMessage(body, status) {
  if (body && typeof body.error === "string" && body.error.length > 0) {
    return body.error;
  }
  return `请求失败（${status}）`;
}
