import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthStatusResponse } from '@styro/vector-engine';
import type { SqliteDatabase } from '../db/connection.js';
import { HttpError } from '../httpError.js';

const PIN_SETTING_KEY = 'workshop_pin_hash';
const SESSION_SECRET_KEY = 'session_secret';
const PIN_REGEX = /^\d{4,6}$/;
const SESSION_TTL_SECONDS = 30 * 24 * 60 * 60;
const RATE_LIMIT_MAX_FAILED = 5;
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

interface SettingRow {
  key: string;
  value: string;
}

interface FailedAttemptRecord {
  count: number;
  resetAtMs: number;
}

function hashPinWithSalt(pin: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPinHash(pin: string, storedValue: string): boolean {
  const parts = storedValue.split(':');
  if (parts.length !== 2) {
    return false;
  }
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  const actualBuf = crypto.scryptSync(pin, salt, 32);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function constantTimeStringEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a, 'utf8');
  const bBuf = Buffer.from(b, 'utf8');
  if (aBuf.length !== bBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export function getClientIp(req: Request): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

export function extractRequestAuth(req: Request): { token?: string; pin?: string } {
  let token: string | undefined;
  const authHeader = req.header('authorization');
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    const candidate = authHeader.slice(7).trim();
    if (candidate) {
      token = candidate;
    }
  }
  if (!token) {
    const headerToken = req.header('x-workshop-token');
    if (typeof headerToken === 'string' && headerToken.trim().length > 0) {
      token = headerToken.trim();
    }
  }
  if (!token && typeof req.query.token === 'string' && req.query.token.trim().length > 0) {
    token = req.query.token.trim();
  }

  let pin: string | undefined;
  const headerPin = req.header('x-workshop-pin');
  if (typeof headerPin === 'string' && headerPin.trim().length > 0) {
    pin = headerPin.trim();
  } else if (typeof req.query.pin === 'string' && req.query.pin.trim().length > 0) {
    pin = req.query.pin.trim();
  }

  return { token, pin };
}

export class AuthService {
  private readonly db: SqliteDatabase;
  private cachedSessionSecret: string | null = null;
  private readonly failedAttempts = new Map<string, FailedAttemptRecord>();

  constructor(db: SqliteDatabase) {
    this.db = db;
  }

  private getEnvPin(): string | null {
    const raw = process.env.WORKSHOP_PIN?.trim();
    if (raw && PIN_REGEX.test(raw)) {
      return raw;
    }
    return null;
  }

  private getStoredPinHash(): string | null {
    const row = this.db
      .prepare<SettingRow>('SELECT key, value FROM app_settings WHERE key = ?')
      .get(PIN_SETTING_KEY);
    return row?.value ?? null;
  }

  private getSessionSecret(): string {
    const envSecret = process.env.SESSION_SECRET?.trim();
    if (envSecret && envSecret.length >= 16) {
      return envSecret;
    }
    if (this.cachedSessionSecret) {
      return this.cachedSessionSecret;
    }

    const row = this.db
      .prepare<SettingRow>('SELECT key, value FROM app_settings WHERE key = ?')
      .get(SESSION_SECRET_KEY);
    if (row?.value && row.value.length >= 32) {
      this.cachedSessionSecret = row.value;
      return row.value;
    }

    const generated = crypto.randomBytes(32).toString('hex');
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .run(SESSION_SECRET_KEY, generated);
    this.cachedSessionSecret = generated;
    return generated;
  }

  private getActivePinDigest(): string {
    const envPin = this.getEnvPin();
    if (envPin) {
      return crypto.createHash('sha256').update(`env:${envPin}`).digest('hex').slice(0, 16);
    }
    const storedHash = this.getStoredPinHash();
    if (storedHash) {
      return crypto.createHash('sha256').update(`db:${storedHash}`).digest('hex').slice(0, 16);
    }
    return 'none';
  }

  getPinSource(): 'none' | 'env' | 'db' {
    if (this.getEnvPin()) {
      return 'env';
    }
    if (this.getStoredPinHash()) {
      return 'db';
    }
    return 'none';
  }

  isPinEnabled(): boolean {
    return this.getPinSource() !== 'none';
  }

  verifyPin(candidate?: string): boolean {
    const source = this.getPinSource();
    if (source === 'none') {
      return true;
    }
    if (!candidate || !PIN_REGEX.test(candidate)) {
      return false;
    }
    if (source === 'env') {
      const envPin = this.getEnvPin();
      return envPin !== null && constantTimeStringEqual(candidate, envPin);
    }
    const storedHash = this.getStoredPinHash();
    return storedHash !== null && verifyPinHash(candidate, storedHash);
  }

  issueSessionToken(): string {
    const expSec = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
    const pinSig = this.getActivePinDigest();
    const payload = `s1.${expSec}.${pinSig}`;
    const hmacHex = crypto
      .createHmac('sha256', this.getSessionSecret())
      .update(payload)
      .digest('hex');
    return `${payload}.${hmacHex}`;
  }

  verifySessionToken(token?: string): boolean {
    if (!token || !this.isPinEnabled()) {
      return false;
    }
    const parts = token.split('.');
    if (parts.length !== 4) {
      return false;
    }
    const [version, expStr, pinSig, hmacHex] = parts;
    if (version !== 's1' || !expStr || !pinSig || !hmacHex) {
      return false;
    }
    const expSec = Number(expStr);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(expSec) || expSec <= nowSec) {
      return false;
    }
    if (!constantTimeStringEqual(pinSig, this.getActivePinDigest())) {
      return false;
    }

    const payload = `${version}.${expStr}.${pinSig}`;
    const expectedHmac = crypto
      .createHmac('sha256', this.getSessionSecret())
      .update(payload)
      .digest('hex');
    return constantTimeStringEqual(hmacHex, expectedHmac);
  }

  isRequestAuthenticated(req: Request): boolean {
    if (!this.isPinEnabled()) {
      return true;
    }
    const { token, pin } = extractRequestAuth(req);
    if (token && this.verifySessionToken(token)) {
      return true;
    }
    if (pin && this.verifyPin(pin)) {
      return true;
    }
    return false;
  }

  checkRateLimit(ip: string): { allowed: boolean; retryAfterSeconds: number } {
    const entry = this.failedAttempts.get(ip);
    if (!entry) {
      return { allowed: true, retryAfterSeconds: 0 };
    }
    const now = Date.now();
    if (now >= entry.resetAtMs) {
      this.failedAttempts.delete(ip);
      return { allowed: true, retryAfterSeconds: 0 };
    }
    if (entry.count >= RATE_LIMIT_MAX_FAILED) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAtMs - now) / 1000)),
      };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  }

  recordFailedAttempt(ip: string): void {
    const now = Date.now();
    const existing = this.failedAttempts.get(ip);
    if (!existing || now >= existing.resetAtMs) {
      this.failedAttempts.set(ip, {
        count: 1,
        resetAtMs: now + RATE_LIMIT_WINDOW_MS,
      });
      return;
    }
    existing.count += 1;
  }

  resetAttempts(ip: string): void {
    this.failedAttempts.delete(ip);
  }

  getStatus(auth?: { token?: string; pin?: string }): AuthStatusResponse {
    const pinSource = this.getPinSource();
    const pinEnabled = pinSource !== 'none';
    const authenticated = !pinEnabled
      ? true
      : Boolean(
          (auth?.token && this.verifySessionToken(auth.token)) ||
            (auth?.pin && this.verifyPin(auth.pin))
        );
    return {
      pinEnabled,
      authenticated,
      pinSource,
    };
  }

  setPin(params: { currentPin?: string; newPin: string }): AuthStatusResponse {
    if (this.getPinSource() === 'env') {
      throw new HttpError(
        400,
        'PIN dikunci lewat environment server (WORKSHOP_PIN) dan tidak bisa diubah dari aplikasi.'
      );
    }

    const cleanNew = typeof params.newPin === 'string' ? params.newPin.trim() : '';
    if (!PIN_REGEX.test(cleanNew)) {
      throw new HttpError(400, 'PIN bengkel harus terdiri dari 4 hingga 6 angka.');
    }

    if (this.isPinEnabled() && !this.verifyPin(params.currentPin?.trim())) {
      throw new HttpError(401, 'PIN lama salah.');
    }

    const hashed = hashPinWithSalt(cleanNew);
    this.db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
      )
      .run(PIN_SETTING_KEY, hashed);

    return this.getStatus({ pin: cleanNew });
  }

  disablePin(currentPin?: string): AuthStatusResponse {
    if (this.getPinSource() === 'env') {
      throw new HttpError(
        400,
        'PIN dikunci lewat environment server (WORKSHOP_PIN) dan tidak bisa dimatikan dari aplikasi.'
      );
    }

    if (!this.isPinEnabled()) {
      return this.getStatus();
    }

    if (!this.verifyPin(currentPin?.trim())) {
      throw new HttpError(401, 'PIN saat ini salah.');
    }

    this.db.prepare('DELETE FROM app_settings WHERE key = ?').run(PIN_SETTING_KEY);
    return this.getStatus();
  }
}

export function createPinAuthMiddleware(authService: AuthService) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!authService.isPinEnabled()) {
      next();
      return;
    }

    const { token, pin } = extractRequestAuth(req);
    if (token && authService.verifySessionToken(token)) {
      next();
      return;
    }

    const ip = getClientIp(req);
    const rate = authService.checkRateLimit(ip);
    if (!rate.allowed) {
      res.status(429).json({
        error: `Terlalu banyak percobaan PIN salah. Coba lagi dalam ${Math.ceil(rate.retryAfterSeconds / 60)} menit.`,
        code: 'RATE_LIMITED',
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    if (pin && authService.verifyPin(pin)) {
      authService.resetAttempts(ip);
      next();
      return;
    }

    if (pin) {
      authService.recordFailedAttempt(ip);
    }

    res.status(401).json({
      error: 'PIN bengkel diperlukan atau salah.',
      code: 'PIN_REQUIRED',
    });
  };
}
