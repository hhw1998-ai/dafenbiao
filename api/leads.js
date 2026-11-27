// GET /api/leads?pw=...[&kind=personal] — 供 admin.html 查看问卷线索。
// 默认读企业线索 data/leads.json；kind=personal 时读个人线索 data/personal-leads.json。
// 密码校验：Vercel 环境变量 ADMIN_PASSWORD，未设置时默认 HHWSDQC（他的微信号，好记；请在部署后改掉）。
// 数据只经过这个接口返回，不在网站上公开成静态文件。
const OWNER = "hhw1998-ai";
const REPO = "dafenbiao-leads";
const BRANCH = "main";

function json(res, code, obj) {
  res.status(code).setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(obj));
}

module.exports = async (req, res) => {
  if (req.method !== "GET") return json(res, 405, { ok: false, error: "method_not_allowed" });
  const pw = String((req.query && req.query.pw) || "");
  const expected = process.env.ADMIN_PASSWORD || "HHWSDQC";
  if (!pw || pw !== expected) return json(res, 401, { ok: false, error: "unauthorized" });
  const token = process.env.GITHUB_TOKEN;
  if (!token) return json(res, 503, { ok: false, error: "not_configured" });
  const kind = String((req.query && req.query.kind) || "");
  const PATH = kind === "personal" ? "data/personal-leads.json" : "data/leads.json";

  const r = await fetch(
    `https://api.github.com/repos/${OWNER}/${REPO}/contents/${encodeURIComponent(PATH)}?ref=${BRANCH}`,
    {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "dafenbiao-leads",
      },
    }
  );
  if (r.status === 404) return json(res, 200, { ok: true, leads: [] });
  if (r.status !== 200) return json(res, 502, { ok: false, error: "github_read_failed", status: r.status });
  const cur = await r.json();
  let list = [];
  try {
    const parsed = JSON.parse(Buffer.from(cur.content || "", "base64").toString("utf-8"));
    if (Array.isArray(parsed)) list = parsed;
  } catch (e) { list = []; }
  return json(res, 200, { ok: true, leads: list });
};
