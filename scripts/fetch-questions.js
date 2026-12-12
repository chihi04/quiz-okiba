const fs = require("fs");

const SOURCE_URL = process.env.SOURCE_URL;
if (!SOURCE_URL || SOURCE_URL.includes("あなたのURL")) {
  console.error("エラー: SOURCE_URL に正しいURLを設定してください。");
  process.exit(1);
}

// 簡易CSVパーサー（セル内のカンマや改行にも対応）
function parseCSV(text) {
  const rows = [];
  let row = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const next = text[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === "," && !inQuotes) {
      row.push(current);
      current = "";
    } else if ((char === "\r" || char === "\n") && !inQuotes) {
      if (char === "\r" && next === "\n") i++;
      row.push(current);
      rows.push(row);
      row = [];
      current = "";
    } else {
      current += char;
    }
  }
  if (current !== "" || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

function normalizeItems(rawList) {
  return rawList
    .map((item, idx) => {
      const question = String(item.question ?? item.q ?? "").trim();
      const answer = String(item.answer ?? item.a ?? "").trim();
      if (!question || !answer) return null;

      const diff = Number(item.difficulty ?? item.level);
      const difficulty = Number.isFinite(diff) && diff >= 1 && diff <= 5 ? Math.round(diff) : 3;

      const rawTags = Array.isArray(item.tags)
        ? item.tags
        : String(item.tags ?? "").split(/[,、\s ]+/);
      const tags = [...new Set(rawTags.map((t) => String(t).trim()).filter(Boolean))];

      const approvedRaw = String(item.approved ?? "true").trim().toLowerCase();
      const approved = !(approvedRaw === "false" || approvedRaw === "未承認" || approvedRaw === "0");

      return {
        id: String(item.id || `auto-${idx + 1}`).trim(),
        question,
        answer,
        difficulty,
        tags,
        explanation: String(item.explanation ?? item.explain ?? "").trim(),
        approved
      };
    })
    .filter(Boolean);
}

async function main() {
  console.log("データ取得中...");
  const res = await fetch(SOURCE_URL);
  if (!res.ok) {
    throw new Error(`取得失敗: HTTP ${res.status}`);
  }
  const text = await res.text();
  let items = [];

  try {
    // まずJSONとして解析を試みる（GAS用）
    const json = JSON.parse(text);
    const list = Array.isArray(json) ? json : json.questions || [];
    items = normalizeItems(list);
  } catch {
    // JSONでなければCSVとして解析（スプレッドシート公開CSV用）
    const rows = parseCSV(text);
    if (rows.length >= 2) {
      const headers = rows[0].map((h) => h.trim());
      const records = rows.slice(1).map((r) => {
        const obj = {};
        headers.forEach((h, i) => {
          if (h) obj[h] = r[i] ?? "";
        });
        return obj;
      });
      items = normalizeItems(records);
    }
  }

  if (items.length === 0) {
    throw new Error("有効な問題データが0件だったため、上書きを中止しました。");
  }

  const output = {
    app: "quiz_okiba",
    updatedAt: new Date().toISOString(),
    questions: items
  };

  fs.writeFileSync("questions.json", JSON.stringify(output, null, 2) + "\n", "utf-8");
  console.log(`完了: ${items.length} 問を questions.json に保存しました。`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
