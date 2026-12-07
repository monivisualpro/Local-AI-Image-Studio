'use strict';
/** Hugging Face helpers: paginated file listing, URLs, friendly errors (gated / not found / offline). */
const engine = require('./downloadEngine.cjs');

const base = () => (process.env.HF_ENDPOINT || 'https://huggingface.co').replace(/\/+$/, '');

function encodePath(p) {
  return String(p).split('/').map(encodeURIComponent).join('/');
}

function resolveUrl(repo, filePath, revision = 'main') {
  return `${base()}/${repo}/resolve/${encodeURIComponent(revision)}/${encodePath(filePath)}?download=true`;
}

function hfError(status, repo) {
  let err;
  if (status === 401 || status === 403) {
    err = new Error(`"${repo}" needs permission. Open https://huggingface.co/${repo}, accept its licence, then add a free access token in Settings.`);
    err.code = 'gated';
  } else if (status === 404) {
    err = new Error(`"${repo}" was not found on Hugging Face. It may have been renamed or removed.`);
    err.code = 'not-found';
  } else {
    err = new Error(`Hugging Face answered HTTP ${status} for "${repo}".`);
    err.code = 'http';
  }
  err.status = status;
  err.repo = repo;
  return err;
}

async function getJson(url, repo, token, attempt = 1) {
  const headers = { 'User-Agent': 'local-ai-image-studio' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const res = await engine.fetch(url, { headers, redirect: 'follow' });
    if (!res.ok) throw hfError(res.status, repo);
    return { json: await res.json(), link: res.headers.get('link') || '' };
  } catch (err) {
    const retryable = !err.status || err.status >= 500 || err.status === 429;
    if (retryable && attempt < 4) {
      await new Promise((r) => setTimeout(r, 500 * attempt));
      return getJson(url, repo, token, attempt + 1);
    }
    if (!err.status) {
      const e = new Error(`Cannot reach Hugging Face: ${engine.explainNetworkError(err)}`);
      e.code = 'offline';
      throw e;
    }
    throw err;
  }
}

/** Every file of a repository: [{path, size, sha256?}] (follows the paginated listing). */
async function fetchTree(repo, token, revision = 'main') {
  const all = [];
  let url = `${base()}/api/models/${repo}/tree/${encodeURIComponent(revision)}?recursive=true`;
  for (let page = 0; page < 100 && url; page++) {
    const { json, link } = await getJson(url, repo, token);
    if (!Array.isArray(json)) break;
    all.push(...json);
    const next = /<([^>]+)>;\s*rel="next"/i.exec(link);
    url = next ? new URL(next[1], base()).toString() : '';
  }
  return all
    .filter((e) => e && e.type === 'file' && typeof e.path === 'string')
    .map((e) => ({ path: e.path, size: Number(e.size) || 0, sha256: e.lfs && typeof e.lfs.oid === 'string' ? e.lfs.oid : undefined }));
}

module.exports = { fetchTree, resolveUrl, base, hfError };
