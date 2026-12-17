// Set generous test rate limits before importing the Express app
process.env.NODE_ENV = 'test';
process.env.AUTH_RATE_LIMIT_MAX = '1000';
process.env.RATE_LIMIT_MAX = '5000';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

import { Server as SocketIOServer } from 'socket.io';
import WebSocket from 'ws';
import app from '../src/app';
import prisma from '../src/config/prisma';
import { registerChatHandler } from '../src/sockets/chatHandler';
import { pingUrl } from '../src/utils/keepAlive';

interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

const results: TestResult[] = [];
let baseUrl = '';
let port = 0;

async function runTest(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log(`  PASS  ${name}`);
  } catch (err: any) {
    const message = err?.stack || err?.message || String(err);
    results.push({ name, passed: false, error: message });
    console.error(`  FAIL  ${name}\n        ${message}`);
  }
}

async function apiJson(
  method: string,
  route: string,
  options: { token?: string; body?: unknown } = {}
): Promise<{ status: number; json: any; text: string }> {
  const headers: Record<string, string> = {};
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  const res = await fetch(`${baseUrl}${route}`, { method, headers, body });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

class SocketChatTestClient {
  private ws: WebSocket;
  private events: Array<{ event: string; payload: any }> = [];
  private waiters: Array<{
    event: string;
    predicate?: (payload: any) => boolean;
    resolve: (payload: any) => void;
    reject: (err: Error) => void;
    timer: NodeJS.Timeout;
  }> = [];

  private constructor(ws: WebSocket) {
    this.ws = ws;
  }

  static connect(portNum: number, token: string): Promise<SocketChatTestClient> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${portNum}/socket.io/?EIO=4&transport=websocket`);
      const client = new SocketChatTestClient(ws);
      let handshakeDone = false;

      const timeout = setTimeout(() => {
        if (!handshakeDone) {
          ws.close();
          reject(new Error('Socket.IO /chat handshake timed out'));
        }
      }, 10000);

      ws.on('error', (err) => {
        if (!handshakeDone) {
          clearTimeout(timeout);
          reject(err);
        }
      });

      ws.on('message', (raw) => {
        const msg = raw.toString();
        if (msg === '2') {
          ws.send('3');
          return;
        }
        if (msg.startsWith('0')) {
          ws.send(`40/chat,${JSON.stringify({ token })}`);
          return;
        }
        if (msg.startsWith('40/chat')) {
          handshakeDone = true;
          clearTimeout(timeout);
          resolve(client);
          return;
        }
        if (msg.startsWith('44/chat')) {
          handshakeDone = true;
          clearTimeout(timeout);
          reject(new Error(`Socket.IO /chat auth rejected: ${msg}`));
          return;
        }
        if (msg.startsWith('42/chat,')) {
          const parsed = JSON.parse(msg.slice('42/chat,'.length));
          const event = parsed[0] as string;
          const payload = parsed[1];
          client.dispatch(event, payload);
        }
      });
    });
  }

  private dispatch(event: string, payload: any) {
    for (let i = 0; i < this.waiters.length; i++) {
      const w = this.waiters[i];
      if (w.event === event && (!w.predicate || w.predicate(payload))) {
        clearTimeout(w.timer);
        this.waiters.splice(i, 1);
        w.resolve(payload);
        return;
      }
    }
    this.events.push({ event, payload });
  }

  emit(event: string, payload: Record<string, any>) {
    this.ws.send(`42/chat,${JSON.stringify([event, payload])}`);
  }

  waitFor(
    event: string,
    predicate?: (payload: any) => boolean,
    timeoutMs = 8000
  ): Promise<any> {
    const existingIdx = this.events.findIndex(
      (e) => e.event === event && (!predicate || predicate(e.payload))
    );
    if (existingIdx !== -1) {
      return Promise.resolve(this.events.splice(existingIdx, 1)[0].payload);
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.findIndex((w) => w.timer === timer);
        if (idx !== -1) this.waiters.splice(idx, 1);
        reject(new Error(`Timed out waiting for socket event "${event}"`));
      }, timeoutMs);

      this.waiters.push({ event, predicate, resolve, reject, timer });
    });
  }

  close() {
    for (const w of this.waiters) {
      clearTimeout(w.timer);
    }
    this.waiters = [];
    this.ws.close();
  }
}

async function main() {
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: { origin: '*', methods: ['GET', 'POST'] },
  });
  app.set('io', io);
  registerChatHandler(io);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => {
      const addr = httpServer.address();
      if (addr && typeof addr === 'object') {
        port = addr.port;
        baseUrl = `http://127.0.0.1:${port}`;
      }
      resolve();
    });
  });

  console.log(`\nSwapSkills E2E API & Socket Test Suite running against ${baseUrl}\n`);

  const testPassword = 'TestPassword123!';
  let userA = { id: 0, uid: '', username: '', accessToken: '', refreshToken: '', recoveryKey: '' };
  let userB = { id: 0, uid: '', username: '', accessToken: '', refreshToken: '', recoveryKey: '' };
  let adminToken = '';
  let skill1Id = 0;
  let skill2Id = 0;
  let matchRequestId = 0;
  let matchId = 0;
  let chatRoomId = 0;
  let firstMessageId = 0;
  let sessionId = 0;
  let communityId = 0;
  let postId = 0;
  let commentId = 0;
  let notificationId = 0;
  let uploadedFilePath = '';

  try {
    // ── 1. Health & Keep-Alive Ping ──────────────────────────────────────────
    await runTest('GET /api/health and /api/ping return ok status', async () => {
      const ping = await apiJson('GET', '/api/ping');
      assert.equal(ping.status, 200, ping.text);
      assert.equal(ping.json.status, 'ok');
      assert.equal(await pingUrl(`${baseUrl}/api/ping`), 200);

      const res = await apiJson('GET', '/api/health');
      assert.equal(res.status, 200, res.text);
      assert.equal(res.json.status, 'ok');
      assert.equal(res.json.db, 'connected');
    });

    // ── 2. Auth ──────────────────────────────────────────────────────────────
    await runTest('POST /api/auth/register rejects weak password and creates two users', async () => {
      const bad = await apiJson('POST', '/api/auth/register', { body: { password: '123' } });
      assert.equal(bad.status, 400);

      const regA = await apiJson('POST', '/api/auth/register', { body: { password: testPassword } });
      assert.equal(regA.status, 201, regA.text);
      assert.equal(regA.json.success, true);
      assert.ok(regA.json.data.user.id > 0);
      assert.ok(regA.json.data.recoveryKey.length >= 32);
      userA = {
        id: regA.json.data.user.id,
        uid: regA.json.data.user.uid,
        username: regA.json.data.user.username,
        accessToken: regA.json.data.accessToken,
        refreshToken: regA.json.data.refreshToken,
        recoveryKey: regA.json.data.recoveryKey,
      };

      const regB = await apiJson('POST', '/api/auth/register', { body: { password: testPassword } });
      assert.equal(regB.status, 201, regB.text);
      userB = {
        id: regB.json.data.user.id,
        uid: regB.json.data.user.uid,
        username: regB.json.data.user.username,
        accessToken: regB.json.data.accessToken,
        refreshToken: regB.json.data.refreshToken,
        recoveryKey: regB.json.data.recoveryKey,
      };
    });

    await runTest('POST /api/auth/login validates credentials and returns user id', async () => {
      const bad = await apiJson('POST', '/api/auth/login', {
        body: { username: userA.username, password: 'wrong-password' },
      });
      assert.equal(bad.status, 401);

      const good = await apiJson('POST', '/api/auth/login', {
        body: { username: userA.username, password: testPassword },
      });
      assert.equal(good.status, 200, good.text);
      assert.equal(good.json.data.user.id, userA.id);
      userA.accessToken = good.json.data.accessToken;
      userA.refreshToken = good.json.data.refreshToken;
    });

    await runTest('POST /api/auth/refresh rotates refresh token and rejects reuse', async () => {
      const oldRefresh = userA.refreshToken;
      const refreshed = await apiJson('POST', '/api/auth/refresh', {
        body: { refreshToken: oldRefresh },
      });
      assert.equal(refreshed.status, 200, refreshed.text);
      userA.accessToken = refreshed.json.data.accessToken;
      userA.refreshToken = refreshed.json.data.refreshToken;

      const reuse = await apiJson('POST', '/api/auth/refresh', {
        body: { refreshToken: oldRefresh },
      });
      assert.equal(reuse.status, 401);
    });

    await runTest('POST /api/auth/recover works case-insensitively and rotates recovery key', async () => {
      const upperKey = userA.recoveryKey.toUpperCase();
      const rec = await apiJson('POST', '/api/auth/recover', {
        body: { username: userA.username, recoveryKey: upperKey },
      });
      assert.equal(rec.status, 200, rec.text);
      assert.ok(rec.json.data.recoveryKey, rec.text);
      assert.notEqual(rec.json.data.recoveryKey, userA.recoveryKey);

      const oldKeyAgain = await apiJson('POST', '/api/auth/recover', {
        body: { username: userA.username, recoveryKey: userA.recoveryKey },
      });
      assert.equal(oldKeyAgain.status, 401);

      userA.accessToken = rec.json.data.accessToken;
      userA.refreshToken = rec.json.data.refreshToken;
      userA.recoveryKey = rec.json.data.recoveryKey;
    });

    await runTest('POST /api/auth/logout revokes JWT JTI immediately', async () => {
      const revokedToken = userB.accessToken;
      const out = await apiJson('POST', '/api/auth/logout', {
        token: revokedToken,
        body: { refreshToken: userB.refreshToken },
      });
      assert.equal(out.status, 200, out.text);

      const blocked = await apiJson('GET', '/api/v1/users/me', { token: revokedToken });
      assert.equal(blocked.status, 401);

      const loginB = await apiJson('POST', '/api/auth/login', {
        body: { username: userB.username, password: testPassword },
      });
      assert.equal(loginB.status, 200, loginB.text);
      userB.accessToken = loginB.json.data.accessToken;
      userB.refreshToken = loginB.json.data.refreshToken;
    });

    // ── 3. Skills ────────────────────────────────────────────────────────────
    await runTest('GET /api/v1/skills, /categories, and /gap succeed', async () => {
      const all = await apiJson('GET', '/api/v1/skills');
      assert.equal(all.status, 200, all.text);
      const list = all.json.data;
      assert.ok(Array.isArray(list) && list.length >= 2);
      skill1Id = list[0].id;
      skill2Id = list[1].id;

      const cats = await apiJson('GET', '/api/v1/skills/categories');
      assert.equal(cats.status, 200, cats.text);

      const gap = await apiJson('GET', '/api/v1/skills/gap');
      assert.equal(gap.status, 200, gap.text);
    });

    // ── 4. Users ─────────────────────────────────────────────────────────────
    await runTest('User profile, availability=evenings, skill add/remove, search & public profile work', async () => {
      const me = await apiJson('GET', '/api/v1/users/me', { token: userA.accessToken });
      assert.equal(me.status, 200, me.text);
      assert.equal(me.json.data.id, userA.id);

      const upd = await apiJson('PUT', '/api/v1/users/me', {
        token: userA.accessToken,
        body: { bio: 'E2E automated tester', availability: 'evenings', experience_level: 'intermediate' },
      });
      assert.equal(upd.status, 200, upd.text);

      // Complementary skills: User A teaches skill1, learns skill2; User B teaches skill2, learns skill1
      assert.equal(
        (await apiJson('POST', '/api/v1/users/me/skills/teach', { token: userA.accessToken, body: { skillId: skill1Id } })).status,
        201
      );
      assert.equal(
        (await apiJson('POST', '/api/v1/users/me/skills/learn', { token: userA.accessToken, body: { skillId: skill2Id } })).status,
        201
      );
      assert.equal(
        (await apiJson('POST', '/api/v1/users/me/skills/teach', { token: userB.accessToken, body: { skillId: skill2Id } })).status,
        201
      );
      assert.equal(
        (await apiJson('POST', '/api/v1/users/me/skills/learn', { token: userB.accessToken, body: { skillId: skill1Id } })).status,
        201
      );

      // Add and remove extra skill on User B
      await apiJson('POST', '/api/v1/users/me/skills/learn', { token: userB.accessToken, body: { skillId: skill2Id } });
      const delLearn = await apiJson('DELETE', `/api/v1/users/me/skills/learn/${skill2Id}`, { token: userB.accessToken });
      assert.equal(delLearn.status, 200);

      const gap = await apiJson('GET', '/api/v1/users/me/skills/gap', { token: userA.accessToken });
      assert.equal(gap.status, 200, gap.text);

      const search = await apiJson('GET', `/api/v1/users/search?q=${encodeURIComponent(userB.username)}`, {
        token: userA.accessToken,
      });
      assert.equal(search.status, 200, search.text);
      assert.ok(search.json.data.some((u: any) => u.username === userB.username));

      const pub = await apiJson('GET', `/api/v1/users/${encodeURIComponent(userB.uid)}`);
      assert.equal(pub.status, 200, pub.text);
      assert.equal(pub.json.data.id, userB.id);
    });

    // ── 5. Matching ──────────────────────────────────────────────────────────
    await runTest('Matching suggestions, request, duplicate guard, accept, and detail work', async () => {
      const sug = await apiJson('GET', '/api/v1/matches/suggestions', { token: userA.accessToken });
      assert.equal(sug.status, 200, sug.text);
      assert.ok(sug.json.data.some((u: any) => u.userId === userB.id), sug.text);

      const reqCreate = await apiJson('POST', '/api/v1/matches/request', {
        token: userA.accessToken,
        body: { receiverId: userB.id, teachSkillId: skill1Id, learnSkillId: skill2Id },
      });
      assert.equal(reqCreate.status, 201, reqCreate.text);
      matchRequestId = reqCreate.json.data.id;

      const dup = await apiJson('POST', '/api/v1/matches/request', {
        token: userA.accessToken,
        body: { receiverId: userB.id, teachSkillId: skill1Id, learnSkillId: skill2Id },
      });
      assert.equal(dup.status, 409);

      const pendingB = await apiJson('GET', '/api/v1/matches/request', { token: userB.accessToken });
      assert.equal(pendingB.status, 200, pendingB.text);
      assert.ok(pendingB.json.data.some((r: any) => r.id === matchRequestId));

      const accepted = await apiJson('PUT', `/api/v1/matches/request/${matchRequestId}`, {
        token: userB.accessToken,
        body: { action: 'accept' },
      });
      assert.equal(accepted.status, 200, accepted.text);
      matchId = accepted.json.data.matchId;
      chatRoomId = accepted.json.data.chatRoomId;
      assert.ok(matchId > 0 && chatRoomId > 0);

      const activeA = await apiJson('GET', '/api/v1/matches', { token: userA.accessToken });
      assert.equal(activeA.status, 200, activeA.text);
      assert.ok(activeA.json.data.some((m: any) => m.id === matchId));

      const detail = await apiJson('GET', `/api/v1/matches/${matchId}`, { token: userA.accessToken });
      assert.equal(detail.status, 200, detail.text);
    });

    // ── 6. Chat REST + Upload + Real-Time Socket.IO ──────────────────────────
    await runTest('Chat rooms, file upload, code snippet preservation, reactions, IDOR checks, and REST read receipt work', async () => {
      const rooms = await apiJson('GET', '/api/v1/chat/rooms', { token: userA.accessToken });
      assert.equal(rooms.status, 200, rooms.text);
      assert.ok(rooms.json.data.some((r: any) => r.id === chatRoomId));

      // Upload a small .txt file via multipart/form-data
      const form = new FormData();
      form.append('file', new Blob(['hello swapskills'], { type: 'text/plain' }), 'notes.txt');
      const uploadRes = await fetch(`${baseUrl}/api/v1/chat/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${userA.accessToken}` },
        body: form,
      });
      const uploadJson: any = await uploadRes.json();
      assert.equal(uploadRes.status, 200, JSON.stringify(uploadJson));
      const fileUrl: string = uploadJson.data.fileUrl;
      const uploadPath = fileUrl.startsWith('http') ? new URL(fileUrl).pathname : fileUrl;
      assert.ok(uploadPath.startsWith('/uploads/'), fileUrl);
      uploadedFilePath = path.resolve(process.cwd(), uploadPath.replace(/^\//, ''));

      const staticRes = await fetch(fileUrl.startsWith('http') ? fileUrl : `${baseUrl}${fileUrl}`);
      assert.equal(staticRes.status, 200);
      assert.equal(await staticRes.text(), 'hello swapskills');

      // Code snippet message should NOT HTML-escape <, >, or &
      const codeSnippet = 'List<String> x = a < b && c > d ? "ok" : "no";';
      const sendMsg = await apiJson('POST', `/api/v1/chat/rooms/${chatRoomId}/messages`, {
        token: userA.accessToken,
        body: { content: codeSnippet, contentType: 'code', language: 'dart' },
      });
      assert.equal(sendMsg.status, 201, sendMsg.text);
      assert.equal(sendMsg.json.data.content, codeSnippet);
      assert.equal(sendMsg.json.data.senderId, userA.id);
      assert.equal(sendMsg.json.data.senderUsername, userA.username);
      firstMessageId = sendMsg.json.data.id;

      // Cross-room reply IDOR check (non-existent / other room message ID)
      const badReply = await apiJson('POST', `/api/v1/chat/rooms/${chatRoomId}/messages`, {
        token: userA.accessToken,
        body: { content: 'bad reply', contentType: 'text', replyToId: 999999999 },
      });
      assert.equal(badReply.status, 400);

      const history = await apiJson('GET', `/api/v1/chat/rooms/${chatRoomId}/messages`, {
        token: userB.accessToken,
      });
      assert.equal(history.status, 200, history.text);
      assert.ok(history.json.data.messages.some((m: any) => m.id === firstMessageId));

      // Reactions
      const reactAdd = await apiJson(
        'POST',
        `/api/v1/chat/rooms/${chatRoomId}/messages/${firstMessageId}/reactions`,
        { token: userB.accessToken, body: { emoji: '🔥' } }
      );
      assert.equal(reactAdd.status, 201, reactAdd.text);
      assert.ok(reactAdd.json.data.reactions.some((r: any) => r.emoji === '🔥'));

      const reactGet = await apiJson(
        'GET',
        `/api/v1/chat/rooms/${chatRoomId}/messages/${firstMessageId}/reactions`,
        { token: userA.accessToken }
      );
      assert.equal(reactGet.status, 200, reactGet.text);

      // Cross-room reaction IDOR rejection
      const reactIdor = await apiJson(
        'POST',
        `/api/v1/chat/rooms/${chatRoomId + 99999}/messages/${firstMessageId}/reactions`,
        { token: userA.accessToken, body: { emoji: '👍' } }
      );
      assert.ok(reactIdor.status === 403 || reactIdor.status === 404);

      const reactDel = await apiJson(
        'DELETE',
        `/api/v1/chat/rooms/${chatRoomId}/messages/${firstMessageId}/reactions/${encodeURIComponent('🔥')}`,
        { token: userB.accessToken }
      );
      assert.equal(reactDel.status, 200, reactDel.text);

      // REST Read receipt
      const readRes = await apiJson('POST', `/api/v1/chat/rooms/${chatRoomId}/read`, {
        token: userB.accessToken,
      });
      assert.equal(readRes.status, 200, readRes.text);
    });

    await runTest('Socket.IO /chat real-time join_room, send_message, typing, and read_receipt work', async () => {
      const sockA = await SocketChatTestClient.connect(port, userA.accessToken);
      const sockB = await SocketChatTestClient.connect(port, userB.accessToken);

      try {
        const pJoinA = sockA.waitFor('room_joined', (p) => p.roomId === chatRoomId, 15000);
        const pJoinB = sockB.waitFor('room_joined', (p) => p.roomId === chatRoomId, 15000);
        sockA.emit('join_room', { roomId: chatRoomId });
        sockB.emit('join_room', { roomId: chatRoomId });
        await Promise.all([pJoinA, pJoinB]);

        const socketText = 'Hello real-time Socket.IO!';
        const pMsgA = sockA.waitFor('new_message', (p) => p.content === socketText, 15000);
        const pMsgB = sockB.waitFor('new_message', (p) => p.content === socketText, 15000);
        sockA.emit('send_message', {
          roomId: chatRoomId,
          content: socketText,
          contentType: 'text',
        });

        const [msgA, msgB] = await Promise.all([pMsgA, pMsgB]);
        assert.equal(msgA.roomId, chatRoomId);
        assert.equal(msgB.senderUsername, userA.username);

        const pTyping = sockB.waitFor('typing', (p) => p.username === userA.username, 15000);
        sockA.emit('typing', { roomId: chatRoomId });
        const typingPayload = await pTyping;
        assert.equal(typingPayload.roomId, chatRoomId);

        const pRead = sockA.waitFor('read_receipt', (p) => p.roomId === chatRoomId, 15000);
        sockB.emit('read', { roomId: chatRoomId });
        const readPayload = await pRead;
        assert.equal(readPayload.roomId, chatRoomId);
      } finally {
        sockA.close();
        sockB.close();
      }
    });

    // ── 7. Sessions ──────────────────────────────────────────────────────────
    await runTest('Sessions schedule (with duration alias & optional skillId), list, status, and notes work', async () => {
      const futureIso = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const created = await apiJson('POST', '/api/v1/sessions', {
        token: userA.accessToken,
        body: { matchId, scheduledAt: futureIso, duration: 45 },
      });
      assert.equal(created.status, 201, created.text);
      sessionId = created.json.data.id;

      const listAll = await apiJson('GET', '/api/v1/sessions', { token: userB.accessToken });
      assert.equal(listAll.status, 200, listAll.text);
      assert.ok(listAll.json.data.some((s: any) => s.id === sessionId && s.partnerUsername === userA.username));

      const byMatch = await apiJson('GET', `/api/v1/sessions/match/${matchId}`, { token: userA.accessToken });
      assert.equal(byMatch.status, 200, byMatch.text);

      const noteCreated = await apiJson('POST', `/api/v1/sessions/${sessionId}/notes`, {
        token: userA.accessToken,
        body: { content: 'Covered basics and exercises' },
      });
      assert.equal(noteCreated.status, 201, noteCreated.text);

      const notes = await apiJson('GET', `/api/v1/sessions/${sessionId}/notes`, { token: userB.accessToken });
      assert.equal(notes.status, 200, notes.text);
      assert.ok(notes.json.data.length >= 1);

      const completed = await apiJson('PUT', `/api/v1/sessions/${sessionId}/status`, {
        token: userA.accessToken,
        body: { status: 'completed' },
      });
      assert.equal(completed.status, 200, completed.text);
    });

    // ── 8. Match Complete & Endorse ──────────────────────────────────────────
    await runTest('Match completion and partner endorsement succeed with reputation update', async () => {
      const done = await apiJson('PUT', `/api/v1/matches/${matchId}/complete`, { token: userA.accessToken });
      assert.equal(done.status, 200, done.text);

      const endorse = await apiJson('POST', `/api/v1/matches/${matchId}/endorse`, {
        token: userA.accessToken,
        body: { skillId: skill2Id, rating: 5 },
      });
      assert.equal(endorse.status, 201, endorse.text);
    });

    // ── 9. Community ─────────────────────────────────────────────────────────
    await runTest('Community listing, posts, upvotes, comments, and delete work', async () => {
      const comms = await apiJson('GET', '/api/v1/community', { token: userA.accessToken });
      assert.equal(comms.status, 200, comms.text);
      assert.ok(Array.isArray(comms.json.data) && comms.json.data.length > 0);
      communityId = comms.json.data[0].id;

      const postCreate = await apiJson('POST', `/api/v1/community/${communityId}/posts`, {
        token: userA.accessToken,
        body: { content: 'E2E automated community post!' },
      });
      assert.equal(postCreate.status, 201, postCreate.text);
      postId = postCreate.json.data.id;

      const posts = await apiJson('GET', `/api/v1/community/${communityId}/posts`, { token: userA.accessToken });
      assert.equal(posts.status, 200, posts.text);
      assert.ok(posts.json.data.posts.some((p: any) => p.id === postId));

      const trending = await apiJson('GET', '/api/v1/community/trending', { token: userA.accessToken });
      assert.equal(trending.status, 200, trending.text);

      const up1 = await apiJson('POST', `/api/v1/community/posts/${postId}/upvote`, { token: userA.accessToken });
      assert.equal(up1.status, 200, up1.text);
      assert.equal(up1.json.data.upvoted, true);

      const up2 = await apiJson('POST', `/api/v1/community/posts/${postId}/upvote`, { token: userA.accessToken });
      assert.equal(up2.status, 200, up2.text);
      assert.equal(up2.json.data.upvoted, false);

      const cmtCreate = await apiJson('POST', `/api/v1/community/posts/${postId}/comments`, {
        token: userB.accessToken,
        body: { content: 'Great tip!' },
      });
      assert.equal(cmtCreate.status, 201, cmtCreate.text);
      commentId = cmtCreate.json.data.id;

      const cmts = await apiJson('GET', `/api/v1/community/posts/${postId}/comments`);
      assert.equal(cmts.status, 200, cmts.text);
      assert.ok(cmts.json.data.some((c: any) => c.id === commentId));

      const cmtUp = await apiJson('POST', `/api/v1/community/comments/${commentId}/upvote`, {
        token: userA.accessToken,
      });
      assert.equal(cmtUp.status, 200, cmtUp.text);

      const delPost = await apiJson('DELETE', `/api/v1/community/posts/${postId}`, { token: userA.accessToken });
      assert.equal(delPost.status, 200, delPost.text);
    });

    // ── 10. Reputation & Notifications ───────────────────────────────────────
    await runTest('Reputation history and notifications endpoints work', async () => {
      const rep = await apiJson('GET', '/api/v1/reputation/me', { token: userA.accessToken });
      assert.equal(rep.status, 200, rep.text);
      assert.equal(rep.json.success, true);
      assert.ok(typeof rep.json.data.trust_score === 'number');
      assert.ok(Array.isArray(rep.json.data.events));

      const notifs = await apiJson('GET', '/api/v1/notifications', { token: userA.accessToken });
      assert.equal(notifs.status, 200, notifs.text);
      assert.ok(notifs.json.data.notifications.length > 0);
      notificationId = notifs.json.data.notifications[0].id;

      const markOne = await apiJson('PUT', `/api/v1/notifications/${notificationId}/read`, {
        token: userA.accessToken,
      });
      assert.equal(markOne.status, 200, markOne.text);

      const markAll = await apiJson('PUT', '/api/v1/notifications/read-all', {
        token: userA.accessToken,
      });
      assert.equal(markAll.status, 200, markAll.text);
    });

    // ── 11. Block & Report ───────────────────────────────────────────────────
    await runTest('User block, unblock, and report endpoints succeed', async () => {
      const blk = await apiJson('POST', `/api/v1/users/me/block/${userB.uid}`, { token: userA.accessToken });
      assert.equal(blk.status, 201, blk.text);

      const unblk = await apiJson('DELETE', `/api/v1/users/me/block/${userB.uid}`, { token: userA.accessToken });
      assert.equal(unblk.status, 200, unblk.text);

      const rep = await apiJson('POST', '/api/v1/users/me/report', {
        token: userA.accessToken,
        body: { targetType: 'user', targetId: userB.id, reason: 'other', detail: 'E2E test report' },
      });
      assert.equal(rep.status, 201, rep.text);
    });

    // ── 12. Admin API & Moderation Flows ────────────────────────────────────
    await runTest('Admin login, moderation, reports, skills, reputation, settings, and audit-log work', async () => {
      let originalSettings: { platform_config?: any; keyword_filter?: { keywords?: string[]; enabled?: boolean } } | null = null;
      try {
      const login = await apiJson('POST', '/api/v1/admin/auth/login', {
        body: { username: 'admin', password: 'admin123' },
      });
      assert.equal(login.status, 200, login.text);
      adminToken = login.json.data.token;
      assert.ok(adminToken, login.text);

      const stats = await apiJson('GET', '/api/v1/admin/dashboard/stats', { token: adminToken });
      assert.equal(stats.status, 200, stats.text);
      assert.ok(Array.isArray(stats.json.data.dau_series));
      assert.ok(stats.json.data.match_funnel);

      assert.equal((await apiJson('GET', '/api/v1/admin/users', { token: adminToken })).status, 200);
      assert.equal((await apiJson('GET', `/api/v1/admin/users/${userA.id}`, { token: adminToken })).status, 200);
      assert.equal((await apiJson('GET', '/api/v1/admin/matches', { token: adminToken })).status, 200);
      assert.equal((await apiJson('GET', `/api/v1/admin/matches/${matchId}`, { token: adminToken })).status, 200);

      // Reports include hydrated reporter_username & reported_username and resolve cleanly
      const reportsRes = await apiJson('GET', '/api/v1/admin/reports', { token: adminToken });
      assert.equal(reportsRes.status, 200, reportsRes.text);
      const userBReport = (reportsRes.json.data.reports || []).find(
        (r: any) => r.target_type === 'user' && r.target_id === userB.id
      );
      assert.ok(userBReport, 'Expected report targeting userB');
      assert.equal(userBReport.reporter_username, userA.username);
      assert.equal(userBReport.reported_username, userB.username);
      const resolvedReport = await apiJson('PUT', `/api/v1/admin/reports/${userBReport.id}`, {
        token: adminToken,
        body: { resolution: 'dismiss' },
      });
      assert.equal(resolvedReport.status, 200, resolvedReport.text);

      // Skills analytics & trending
      const skillsAnalytics = await apiJson('GET', '/api/v1/admin/skills/analytics', { token: adminToken });
      assert.equal(skillsAnalytics.status, 200, skillsAnalytics.text);
      assert.ok(Array.isArray(skillsAnalytics.json.data));
      if (skillsAnalytics.json.data.length > 0) {
        assert.ok(typeof skillsAnalytics.json.data[0].active_matches === 'number');
      }
      assert.equal((await apiJson('GET', '/api/v1/admin/skills/trending', { token: adminToken })).status, 200);

      // Settings save + blocked keyword auto-moderation + approval
      const currentSettings = await apiJson('GET', '/api/v1/admin/settings', { token: adminToken });
      assert.equal(currentSettings.status, 200, currentSettings.text);
      originalSettings = currentSettings.json.data;

      const updatedSettings = await apiJson('PUT', '/api/v1/admin/settings', {
        token: adminToken,
        body: {
          config: { ...(originalSettings?.platform_config ?? {}), sessionRemindersEnabled: true },
          keywords: ['e2ebadkeyword'],
          keywordFilterEnabled: true,
        },
      });
      assert.equal(updatedSettings.status, 200, updatedSettings.text);

      const verifySettings = await apiJson('GET', '/api/v1/admin/settings', { token: adminToken });
      assert.equal(verifySettings.status, 200, verifySettings.text);
      assert.ok((verifySettings.json.data.keyword_filter?.keywords || []).includes('e2ebadkeyword'));

      const flaggedPost = await apiJson('POST', `/api/v1/community/${communityId}/posts`, {
        token: userA.accessToken,
        body: { content: 'Post with e2ebadkeyword inside' },
      });
      assert.equal(flaggedPost.status, 201, flaggedPost.text);
      assert.equal(flaggedPost.json.data.status, 'flagged');
      const flaggedPostId = flaggedPost.json.data.id;

      const modList = await apiJson('GET', '/api/v1/admin/posts?status=flagged', { token: adminToken });
      assert.equal(modList.status, 200, modList.text);
      assert.ok((modList.json.data.posts || []).some((p: any) => p.id === flaggedPostId));

      const approved = await apiJson('PUT', `/api/v1/admin/posts/${flaggedPostId}/status`, {
        token: adminToken,
        body: { status: 'active' },
      });
      assert.equal(approved.status, 200, approved.text);
      assert.equal(approved.json.data.status, 'active');

      await apiJson('DELETE', `/api/v1/community/posts/${flaggedPostId}`, { token: userA.accessToken });

      // Reputation outliers & manual trust adjustment
      assert.equal((await apiJson('GET', '/api/v1/admin/reputation/outliers', { token: adminToken })).status, 200);
      const adj = await apiJson('POST', '/api/v1/admin/reputation/adjust', {
        token: adminToken,
        body: { userId: userB.id, delta: -5, reason: 'E2E score adjustment' },
      });
      assert.equal(adj.status, 200, adj.text);
      assert.equal(typeof adj.json.data.newScore, 'number');

      // Audit log admin filter & metadata
      const audit = await apiJson('GET', '/api/v1/admin/audit-log?admin=admin', { token: adminToken });
      assert.equal(audit.status, 200, audit.text);
      assert.ok((audit.json.data.entries || []).length > 0);
      assert.ok(audit.json.data.entries.every((entry: any) => entry.admin_username === 'admin'));

      assert.equal((await apiJson('GET', '/api/v1/admin/admins', { token: adminToken })).status, 200);
      } finally {
        if (adminToken && originalSettings) {
          await apiJson('PUT', '/api/v1/admin/settings', {
            token: adminToken,
            body: {
              config: originalSettings.platform_config ?? {},
              keywords: originalSettings.keyword_filter?.keywords ?? [],
              keywordFilterEnabled: originalSettings.keyword_filter?.enabled ?? true,
            },
          }).catch(() => {});
        }
      }
    });
  } finally {
    // Clean up test records & uploaded file
    if (userB.id) {
      await prisma.report.deleteMany({ where: { target_id: userB.id, target_type: 'user' } }).catch(() => {});
    }
    if (userA.accessToken) {
      await apiJson('DELETE', '/api/v1/users/me', { token: userA.accessToken }).catch(() => {});
    }
    if (userB.accessToken) {
      await apiJson('DELETE', '/api/v1/users/me', { token: userB.accessToken }).catch(() => {});
    }
    if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
      fs.unlinkSync(uploadedFilePath);
    }

    await new Promise<void>((resolve) => {
      io.close(() => {
        httpServer.close(() => resolve());
      });
    });
    await prisma.$disconnect();
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`\nSummary: ${passed}/${results.length} passed, ${failed} failed.`);
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error('Fatal E2E runner error:', err);
  process.exit(1);
});
