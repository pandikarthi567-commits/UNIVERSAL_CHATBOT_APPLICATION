export const answerFormats = { pdf: "PDF", txt: "Plain text", md: "Markdown", json: "JSON", csv: "CSV" };

const formatPattern = "pdf|plain text|text|txt|markdown|md|json|csv";
const exportOnly = new RegExp(
  `^(?:(?:generate|create|export|download|save)(?:\\s+(?:the|a))?\\s+)?(${formatPattern})(?:\\s+(?:format|file))?(?:\\s+(?:la\\s+)?(?:generate\\s+)?(?:venum|vendum|pannu(?:nga)?|kudunga|kodunga|வேண்டும்|கொடுங்கள்))?[.!?]?$`,
  "iu",
);
const formatSuffix = new RegExp(
  `(?:\\s+|[,;]\\s*)(?:(?:as|in|into)\\s+(?:a\\s+)?(${formatPattern})(?:\\s+(?:format|file))?|(${formatPattern})(?:\\s+(?:format|file))?\\s+(?:la\\s+)?(?:venum|vendum|pannu(?:nga)?|kudunga|kodunga|வேண்டும்|கொடுங்கள்))[.!?]?$`,
  "iu",
);
const formatPrefix = new RegExp(
  `^(?:generate|create|export|download|save|provide|give me|send me)\\s+(?:a\\s+)?(${formatPattern})(?:\\s+file)?\\s+(?:about|on|for)\\s+(.+)$`,
  "iu",
);
const previousAnswer = /^(?:please\s+)?(?:export|download|save|give me|send me)\s+(?:(?:the|last|previous|latest)\s+){0,2}(?:answer|response|result)$/iu;

function normalizeFormat(value) {
  const format = value.toLowerCase();
  if (format === "text" || format === "plain text") return "txt";
  if (format === "markdown") return "md";
  return format;
}

export function parseAnswerExport(input) {
  const question = input.trim();
  const command = exportOnly.exec(question);
  if (command) return { format: normalizeFormat(command[1]), question: "" };
  const prefix = formatPrefix.exec(question);
  if (prefix) return { format: normalizeFormat(prefix[1]), question: prefix[2] };
  const suffix = formatSuffix.exec(question);
  if (!suffix) return { format: null, question };
  const prompt = question.slice(0, suffix.index).replace(/[\s,;]+$/, "");
  return {
    format: normalizeFormat(suffix[1] || suffix[2]),
    question: previousAnswer.test(prompt) ? "" : prompt,
  };
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function csvCell(value) {
  const string = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  const safe = typeof value === "string" && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(string) ? "'" + string : string;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export function exportAnswer(format, { question, answer, project, source, records }) {
  let content;
  let type = "text/plain";
  if (format === "json") {
    content = JSON.stringify({ project, source, question, answer, records }, null, 2);
    type = "application/json";
  } else if (format === "csv") {
    if (!Array.isArray(records) || !records.length) throw new Error("This answer has no structured data to export.");
    const columns = [...new Set(records.flatMap(row => Object.keys(row)))];
    content = "\uFEFF" + [columns.map(csvCell), ...records.map(row => columns.map(column => csvCell(row[column])))]
      .map(row => row.join(",")).join("\r\n");
    type = "text/csv";
  } else if (format === "md") {
    content = "# " + (project || "Universal Chatbot") + "\n\n## Question\n\n" + question + "\n\n## Answer\n\n" + answer;
    type = "text/markdown";
  } else if (format === "txt") {
    content = [project, source, "", question, "", answer].join("\n");
  } else {
    throw new Error("Unsupported export format.");
  }
  downloadBlob(new Blob([content], { type: type + ";charset=utf-8" }), "universal-chatbot-answer." + format);
}
