#!/usr/bin/env node
// 여러 컴퓨터 함께 보기 설정.
// 사용법: node scripts/share-setup.mjs [--name 이름] [--dir 공유폴더] [--view] [--off] [--no-restart]
//   --name  이 컴퓨터를 사무실에서 부를 이름(예: 집, 맥북, 학교). 없으면 컴퓨터 이름
//   --dir   모든 컴퓨터가 같이 쓰는 클라우드 동기화 폴더. 없으면 구글 드라이브 → OneDrive 순으로 찾아
//           그 안에 claude-office-share 폴더를 쓴다
//   --view  이 컴퓨터는 보기만(내 사무실은 올리지 않음)
//   --off   함께 보기 끄기
// ~/.claude-office/config.json 의 share 만 바꾸고 다른 설정은 그대로 둔다. 끝나면 서버를 다시 켠다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { configFile, officeHome, REPO_DIR, IS_WIN } from '../server/paths.mjs';
import { fail, has, requireNode, say } from './common.mjs';

requireNode();
const args = process.argv.slice(2);
const val = (flag) => {
  const i = args.indexOf(flag);
  if (i >= 0 && args[i + 1] && !args[i + 1].startsWith('--')) return args[i + 1];
  const eq = args.find((a) => a.startsWith(flag + '='));
  return eq ? eq.slice(flag.length + 1) : null;
};
const SUB = 'claude-office-share';
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

/** 클라우드 동기화 폴더 찾기 — 구글 드라이브가 먼저, 다음 OneDrive */
export function findCloudDirs() {
  const found = [];
  const add = (kind, p) => { if (p && isDir(p) && !found.some((f) => f.path === p)) found.push({ kind, path: p }); };
  const home = os.homedir();
  if (IS_WIN) {
    for (const L of 'DEFGHIJKLMNOPQRSTUVWXYZ') for (const n of ['내 드라이브', 'My Drive']) add('구글 드라이브', `${L}:\\${n}`);
    for (const n of ['내 드라이브', 'My Drive']) add('구글 드라이브', path.join(home, 'Google Drive', n));
  } else {
    const cs = path.join(home, 'Library', 'CloudStorage');
    let ents = [];
    try { ents = fs.readdirSync(cs); } catch { /* 없음 */ }
    for (const e of ents.filter((x) => x.startsWith('GoogleDrive'))) for (const n of ['내 드라이브', 'My Drive']) add('구글 드라이브', path.join(cs, e, n));
    for (const n of ['내 드라이브', 'My Drive']) add('구글 드라이브', path.join(home, 'Google Drive', n));
    for (const e of ents.filter((x) => x.startsWith('OneDrive'))) add('OneDrive', path.join(cs, e));
  }
  for (const k of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) add('OneDrive', process.env[k]);
  add('OneDrive', path.join(home, 'OneDrive'));
  return found;
}

function readRaw() {
  try { return JSON.parse(fs.readFileSync(configFile(), 'utf8').replace(/^﻿/, '')) || {}; } catch (e) {
    if (e.code === 'ENOENT') return {};
    fail(`config.json 을 읽지 못했습니다: ${e.message}`, `cannot read config.json: ${e.message}`);
  }
}
function writeRaw(raw) {
  fs.mkdirSync(officeHome(), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(raw, null, 2) + '\n');
}
function restart() {
  if (has('--no-restart')) return;
  const run = (f, extra = []) => spawnSync(process.execPath, [path.join(REPO_DIR, 'scripts', f), ...extra], { stdio: 'inherit' });
  run('stop.mjs');
  run('start.mjs', ['--open']);
}

const raw = readRaw();
if (has('--off')) {
  delete raw.share;
  writeRaw(raw);
  say('여러 컴퓨터 함께 보기를 껐습니다.', 'Multi-computer sharing is off.');
  restart();
  process.exit(0);
}

let dir = val('--dir');
let kind = '직접 지정';
if (!dir && raw.share && raw.share.dir) { dir = raw.share.dir; kind = '기존 설정'; }
if (!dir) {
  const c = findCloudDirs();
  if (!c.length) {
    fail('구글 드라이브나 OneDrive 폴더를 찾지 못했습니다. 클라우드 앱을 설치하거나 --dir 로 공유 폴더를 알려 주세요.',
      'No Google Drive or OneDrive folder found. Install a sync app or pass --dir <shared folder>.');
  }
  dir = path.join(c[0].path, SUB);
  kind = c[0].kind;
}
dir = path.resolve(dir.replace(/^~(?=$|[\\/])/, os.homedir()));
try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {
  fail(`공유 폴더를 만들지 못했습니다: ${dir} (${e.message})`, `cannot create shared folder: ${dir} (${e.message})`);
}
const name = (val('--name') || (raw.share && raw.share.name) || os.hostname()).trim().slice(0, 30);
raw.share = { ...(raw.share || {}), dir, name, publish: !has('--view') };
writeRaw(raw);

say(`여러 컴퓨터 함께 보기를 켰습니다.
  이 컴퓨터 이름: ${name}${has('--view') ? ' (보기만)' : ''}
  공유 폴더(${kind}): ${dir}
다른 컴퓨터에서도 같은 클라우드 계정의 같은 폴더를 쓰도록 설정하세요(이름만 다르게).`,
`Sharing is on. This computer: ${name}${has('--view') ? ' (view only)' : ''}. Shared folder: ${dir}`);
restart();
