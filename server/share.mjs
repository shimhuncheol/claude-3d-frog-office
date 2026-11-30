// 여러 컴퓨터 함께 보기 — 공유 폴더(구글 드라이브·OneDrive 같은 클라우드 동기화 폴더)를 우편함처럼 쓴다.
// 각 컴퓨터는 자기 사무실 요약을 <공유폴더>/<컴퓨터이름>.json 한 장으로 쓰고(publish),
// 화면을 그릴 때 다른 컴퓨터들의 요약을 읽어 한 사무실에 합친다(withRemotes).
// 서버는 여전히 127.0.0.1 에만 열린다 — 네트워크로 나가는 것은 클라우드 앱이 동기화하는 파일뿐이다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SHARE_VERSION = 1;
const LOG_KEEP = 12; // 공유 파일에는 활동 로그를 조금만 — 파일이 작아야 동기화가 빠르다

/** ~ 를 집 폴더로 */
export function expandHome(p) {
  const s = String(p || '');
  return s === '~' || s.startsWith('~/') || s.startsWith('~\\') ? path.join(os.homedir(), s.slice(1)) : s;
}

/** 파일 이름으로 쓸 수 있게 — 글자·숫자·._- 만 남긴다(한글 이름 그대로 가능) */
export function deviceKey(name) {
  return String(name || 'pc').normalize('NFC').replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 40) || 'pc';
}

export const shareOn = (cfg) => !!(cfg && cfg.share && cfg.share.dir);

/** 내 사무실 요약을 공유 폴더에 쓴다. 임시 파일 → 이름 바꾸기(동기화 앱이 반쯤 쓴 파일을 올리지 않게) */
export function publish(snap, cfg, now = Date.now()) {
  if (!shareOn(cfg) || cfg.share.publish === false) return false;
  const dir = path.resolve(expandHome(cfg.share.dir));
  fs.mkdirSync(dir, { recursive: true });
  const people = (snap.people || []).map((p) => ({ ...p, log: (p.log || []).slice(-LOG_KEEP) }));
  const body = { v: SHARE_VERSION, device: cfg.share.name, at: now, people };
  const file = path.join(dir, `${deviceKey(cfg.share.name)}.json`);
  const tmp = path.join(dir, `.${deviceKey(cfg.share.name)}.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(body));
  fs.renameSync(tmp, file);
  return true;
}

/** 다른 컴퓨터들의 요약 — 너무 오래된 것(꺼진 컴퓨터)은 뺀다 */
export function readRemotes(cfg, now = Date.now()) {
  if (!shareOn(cfg)) return [];
  const dir = path.resolve(expandHome(cfg.share.dir));
  const mine = `${deviceKey(cfg.share.name)}.json`;
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const n of names) {
    if (!n.endsWith('.json') || n.startsWith('.') || n === mine) continue;
    try {
      const j = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
      if (!j || j.v !== SHARE_VERSION || !Array.isArray(j.people)) continue;
      const at = Number(j.at) || 0;
      if (now - at > cfg.share.staleSec * 1000) continue; // 꺼졌거나 잠든 컴퓨터
      out.push({ device: String(j.device || n.replace(/\.json$/, '')).slice(0, 30), at, people: j.people });
    } catch {
      /* 동기화 중이라 반쯤 받은 파일 — 다음 번에 */
    }
  }
  return out.sort((a, b) => (a.device < b.device ? -1 : 1));
}

/** 내 사무실 + 다른 컴퓨터 사람들 → 한 사무실. 이름 뒤에 (컴퓨터)를 붙여 가른다 */
export function withRemotes(snap, cfg, now = Date.now(), remotes = readRemotes(cfg, now)) {
  if (!shareOn(cfg)) return snap;
  const me = cfg.share.name;
  const tag = (p, device) => ({ ...p, device, name: `${p.name} (${device})` });
  const people = (snap.people || []).map((p) => tag(p, me));
  for (const r of remotes) {
    for (const p of r.people) {
      if (!p || !(p.id || p.name)) continue;
      people.push({ ...tag(p, r.device), id: `${r.device}::${p.id || p.name}`, remote: true });
    }
  }
  const devices = [{ name: me, self: true, at: now, count: (snap.people || []).length },
    ...remotes.map((r) => ({ name: r.device, self: false, at: r.at, count: r.people.length }))];
  return { ...snap, people, devices };
}
