'use strict';
// 인증: scrypt 해시, 세션 토큰(쿠키), 역할 기반 권한
const crypto = require('crypto');
const { db, audit } = require('./db');

const SESSION_HOURS = Number(process.env.SESSION_HOURS || 8);
const ROLE_LEVEL = { editor: 1, admin: 2 };

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const test = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(hash, 'hex');
  return original.length === test.length && crypto.timingSafeEqual(original, test);
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function login(username, password) {
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !user.active || !verifyPassword(password, user.password_hash)) {
    audit(username, 'login_fail', null);
    return null;
  }
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + SESSION_HOURS * 3600 * 1000;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, user.id, expires);
  audit(user.username, 'login', null);
  return { token, expires };
}

function logout(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

// req.user 설정 (없으면 null)
function loadUser(req, res, next) {
  const token = parseCookies(req).admin_session;
  req.user = null;
  if (token) {
    const row = db.prepare(`
      SELECT u.id, u.username, u.display_name, u.role, u.active, s.expires_at, s.token
      FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
    if (row && row.active && row.expires_at > Date.now()) {
      req.user = { id: row.id, username: row.username, display_name: row.display_name, role: row.role, token };
    } else if (row) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    }
  }
  next();
}

function requireRole(minRole) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: '로그인이 필요합니다.' });
    if ((ROLE_LEVEL[req.user.role] || 0) < ROLE_LEVEL[minRole]) {
      return res.status(403).json({ error: '이 작업을 할 권한이 없습니다.' });
    }
    next();
  };
}

function setSessionCookie(res, token, expires) {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  res.setHeader('Set-Cookie',
    `admin_session=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'admin_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0');
}

// 최초 실행 시 관리자 계정 생성. 비밀번호는 환경변수 ADMIN_PASSWORD로만 받습니다 (코드에 기본값 없음).
// 관리자 계정이 이미 있는 DB는 건드리지 않습니다.
function ensureDefaultAdmin() {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (count > 0) return null;
  const password = process.env.ADMIN_PASSWORD;
  if (!password || password.length < 8) {
    throw new Error('최초 실행입니다. 환경변수 ADMIN_PASSWORD(8자 이상)를 설정한 뒤 다시 실행하세요.');
  }
  const username = process.env.ADMIN_USER || 'admin';
  db.prepare('INSERT INTO users (username, display_name, password_hash, role) VALUES (?, ?, ?, ?)')
    .run(username, '최고 관리자', hashPassword(password), 'admin');
  audit('system', 'create_admin', { username });
  return { username, password: null, generated: false };
}

module.exports = {
  hashPassword, verifyPassword, login, logout, loadUser, requireRole,
  setSessionCookie, clearSessionCookie, ensureDefaultAdmin,
};
