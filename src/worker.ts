/**
 * zosia.cc — Cloudflare Worker
 *
 * - Static assets served via the ASSETS binding (Workers Static Assets).
 * - Bot blocker on /pages/* — returns 403 for AI training crawlers.
 * - Adds security + indexing headers to every response.
 * - Lets browsers keep the fonts for good. A font that changes gets a new name.
 * - Adds the corner bubble to every explainer under /pages/ on the way out, so the
 *   files themselves stay exactly as they were written.
 */

interface Env {
  ASSETS: Fetcher;
}

const BOT_RE =
  /(GPTBot|ChatGPT-User|OAI-SearchBot|ClaudeBot|anthropic-ai|claude-web|CCBot|Bytespider|Google-Extended|FacebookBot|Meta-ExternalAgent|Meta-ExternalFetcher|Amazonbot|Applebot-Extended|PerplexityBot|Cohere-ai|YouBot|Diffbot|Timpibot|AI2Bot|img2dataset|omgili|omgilibot|Scrapy|HTTrack|DataForSeoBot|webzio-extended|PetalBot|Sogou|SemrushBot|AhrefsBot|DotBot|SeekportBot|BLEXBot|MJ12bot|Bytedance)/i;

const BLOCKED_BODY =
  "403 — Access Denied\n\n" +
  "This site does not permit automated crawling or AI training data collection.\n" +
  "See /robots.txt, /ai.txt, and /.well-known/tdmrep.json for our data mining policy.\n";

/** burst.js has to be ready before the first paint; shell.js waits until the page has loaded. */
const SHELL =
  '<script src="/film/burst.js"></script>' +
  '<script type="module" async src="/film/shell.js"></script>';

function withShell(page: Response): Response {
  let done = false;
  return new HTMLRewriter()
    .on("head", {
      element(head) {
        if (done) return;
        done = true;
        head.append(SHELL, { html: true });
      },
    })
    .transform(page);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const isPages = url.pathname === "/pages" || url.pathname.startsWith("/pages/");

    if (isPages && BOT_RE.test(req.headers.get("user-agent") ?? "")) {
      return new Response(BLOCKED_BODY, {
        status: 403,
        headers: {
          "content-type": "text/plain; charset=utf-8",
          "x-robots-tag": "noindex, nofollow, noarchive, nosnippet",
        },
      });
    }

    const upstream = await env.ASSETS.fetch(req);
    const headers = new Headers(upstream.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "DENY");
    if (upstream.ok && url.pathname.startsWith("/film/type/")) {
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
    }
    if (isPages) {
      headers.set(
        "X-Robots-Tag",
        "noindex, nofollow, noarchive, nosnippet, noimageindex, notranslate"
      );
    }

    const res = new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
    const isExplainer =
      url.pathname.startsWith("/pages/") &&
      upstream.ok &&
      (headers.get("content-type") ?? "").includes("text/html");
    return isExplainer ? withShell(res) : res;
  },
};
