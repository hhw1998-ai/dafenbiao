// POST /api/submit-personal — 个人版问卷提交。
// 把一条线索追加到私有仓库 hhw1998-ai/dafenbiao-leads 的 data/personal-leads.json。
// 需要 Vercel 环境变量 GITHUB_TOKEN（fine-grained PAT，仅 dafenbiao-leads 仓库，Contents 读写）。
// 没配 token 时返回 ok:false，前端会走“复制回答发微信”的兜底，不丢线索。
const OWNER = "hhw1998-ai";
const REPO = "dafenbiao-leads";
const PATH = "data/personal-leads.json";
const BRANCH = "main";

function json(res, code, obj) {
  res.status(code).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(obj));
}

async function gh(path, token, method, body) {
  const r = await fetch("https://api.github.com" + path, {
    method: method || "GET",
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "dafenbiao-submit-personal",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return r;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return json(res, 405, { ok: false, error: "method_not_allowed" });
  const token = process.env.GITHUB_TOKEN;
  if (!token) return json(res, 503, { ok: false, error: "not_configured" });

  let b = req.body;
  if (typeof b === "string") {
    try { b = JSON.parse(b); } catch (e) { return json(res, 400, { ok: false, error: "bad_json" }); }
  }
  b = b || {};
  const training = b.training === true;
  const direction = String(b.direction || "").trim();
  const contact = String(b.contact || "").trim();
  const customIdea = b.customIdea === true;
  const ideaDetail = String(b.ideaDetail || "").trim();
  if (typeof b.training !== "boolean") return json(res, 400, { ok: false, error: "bad_training" });
  if (training && (!direction || direction.length > 100)) return json(res, 400, { ok: false, error: "bad_direction" });
  if (!training && direction.length > 100) return json(res, 400, { ok: false, error: "bad_direction" });
  if (!contact || contact.length > 100) return json(res, 400, { ok: false, error: "bad_contact" });
  if (typeof b.customIdea !== "boolean") return json(res, 400, { ok: false, error: "bad_custom_idea" });
  if (ideaDetail.length > 500) return json(res, 400, { ok: false, error: "bad_idea_detail" });

  const lead = {
    ts: new Date().toISOString(),
    training,
    direction,
    contact,
    customIdea,
    ideaDetail,
  };

  const url = `/repos/${OWNER}/${REPO}/contents/${encodeURIComponent(PATH)}?ref=${BRANCH}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const get = await gh(url, token);
    let list = [];
    let sha = null;
    if (get.status === 200) {
      const cur = await get.json();
      sha = cur.sha;
      try {
        const parsed = JSON.parse(Buffer.from(cur.content || "", "base64").toString("utf-8"));
        if (Array.isArray(parsed)) list = parsed;
      } catch (e) { list = []; }
    } else if (get.status !== 404) {
      return json(res, 502, { ok: false, error: "github_read_failed", status: get.status });
    }
    list.push(lead);
    const put = await gh(`/repos/${OWNER}/${REPO}/contents/${encodeURIComponent(PATH)}`, token, "PUT", {
      message: "新增个人版问卷线索",
      content: Buffer.from(JSON.stringify(list, null, 2) + "\n", "utf-8").toString("base64"),
      branch: BRANCH,
      ...(sha ? { sha } : {}),
    });
    if (put.status === 200 || put.status === 201) return json(res, 200, { ok: true });
    if (put.status === 409 && attempt < 2) continue; // 并发写冲突，重读再试
    return json(res, 502, { ok: false, error: "github_write_failed", status: put.status });
  }
  return json(res, 502, { ok: false, error: "github_write_failed" });
};
