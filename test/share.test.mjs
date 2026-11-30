// 여러 컴퓨터 함께 보기(server/share.mjs) 시험 — 임시 폴더만 쓴다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { normalizeConfig } from '../server/config.mjs';
import { deviceKey, publish, readRemotes, withRemotes } from '../server/share.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'office-share-'));
const person = (name, status = 'working') => ({ id: `/p/${name}`, name, path: `/p/${name}`, status, subs: [], subCount: 0, log: [{ at: 'x', k: 'read', a: 'a.md' }] });

test('설정: share 가 없으면 null, dir 이 있으면 기본값을 채운다', () => {
  assert.equal(normalizeConfig({}).share, null);
  assert.equal(normalizeConfig({ share: { dir: '  ' } }).share, null);
  const s = normalizeConfig({ share: { dir: '/x', name: '집', every: 999 } }).share;
  assert.deepEqual({ ...s }, { dir: '/x', name: '집', publish: true, every: 5, staleSec: 90 });
  assert.equal(normalizeConfig({ share: { dir: '/x', publish: false } }).share.publish, false);
});

test('파일 이름: 한글 이름은 그대로, 위험한 글자는 바꾼다', () => {
  assert.equal(deviceKey('집 데스크톱'), '집_데스크톱');
  assert.equal(deviceKey('../맥북'), '.._맥북');
  assert.ok(!deviceKey('a/b\\c').includes('/'));
});

test('두 컴퓨터가 서로의 사람을 본다', () => {
  const dir = tmp();
  const home = normalizeConfig({ share: { dir, name: '집' } });
  const mac = normalizeConfig({ share: { dir, name: '맥북' } });
  const now = Date.now();
  assert.ok(publish({ people: [person('chagok')] }, mac, now));
  assert.ok(publish({ people: [person('AI오피스')] }, home, now));
  const merged = withRemotes({ people: [person('AI오피스')] }, home, now);
  assert.deepEqual(merged.people.map((p) => p.name).sort(), ['AI오피스 (집)', 'chagok (맥북)']);
  const remote = merged.people.find((p) => p.remote);
  assert.equal(remote.id, '맥북::/p/chagok');
  assert.deepEqual(merged.devices.map((d) => d.name), ['집', '맥북']);
  // 내 파일은 다른 컴퓨터 목록에 안 들어간다
  assert.deepEqual(readRemotes(home, now).map((r) => r.device), ['맥북']);
});

test('오래된(꺼진 컴퓨터) 요약은 빼고, 보기만 컴퓨터는 올리지 않는다', () => {
  const dir = tmp();
  const school = normalizeConfig({ share: { dir, name: '학교', publish: false } });
  const mac = normalizeConfig({ share: { dir, name: '맥북' } });
  assert.equal(publish({ people: [person('x')] }, school), false);
  assert.equal(fs.readdirSync(dir).length, 0);
  const now = Date.now();
  publish({ people: [person('old')] }, mac, now - 10 * 60 * 1000);
  assert.equal(readRemotes(school, now).length, 0);
  publish({ people: [person('new')] }, mac, now);
  assert.equal(readRemotes(school, now)[0].people[0].name, 'new');
});

test('공유가 꺼져 있으면 그대로 돌려준다, 깨진 파일은 건너뛴다', () => {
  const snap = { people: [person('a')] };
  assert.equal(withRemotes(snap, normalizeConfig({})), snap);
  const dir = tmp();
  fs.writeFileSync(path.join(dir, '반쯤.json'), '{"v":1,"peop');
  const cfg = normalizeConfig({ share: { dir, name: '집' } });
  assert.deepEqual(readRemotes(cfg), []);
});
