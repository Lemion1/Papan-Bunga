import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthStatusResponse } from '@styro/vector-engine';
import type { SqliteDatabase } from '../db/connection.js';
import { HttpError } from '../httpError.js';

const PIN_SETTING_KEY = 'workshop_pin_hash';
const PIN_REGEX = /^\d{4,6}$/;

interface SettingRow {
  key: string;
  value: string;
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

export function extractRequestPin(req: Request): string | undefined {
  const headerPin = req.header('x-workshop-pin');
  if (typeof headerPin === 'string' && headerPin.trim().length > 0) {
    return headerPin.trim();
  }
  if (typeof req.query.pin === 'string' && req.query.pin.trim().length > 0) {
    return req.query.pin.trim();
  }
  return undefined;
}

export class AuthService {
  private readonly db: SqliteDatabase;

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

  getStatus(candidatePin?: string): AuthStatusResponse {
    const pinSource = this.getPinSource();
    const pinEnabled = pinSource !== 'none';
    return {
      pinEnabled,
      authenticated: pinEnabled ? this.verifyPin(candidatePin) : true,
      pinSource,
    };
  }

  setPin(params: { currentPin?: string; newPin: string }): AuthStatusResponse {
    if (this.getPinSource() === 'env') {
      throw new HttpError(400, 'PIN dikunci lewat environment server (WORKSHOP_PIN) dan tidak bisa diubah dari aplikasi.');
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

    return this.getStatus(cleanNew);
  }

  disablePin(currentPin?: string): AuthStatusResponse {
    if (this.getPinSource() === 'env') {
      throw new HttpError(400, 'PIN dikunci lewat environment server (WORKSHOP_PIN) dan tidak bisa dimatikan dari aplikasi.');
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

    const providedPin = extractRequestPin(req);
    if (!authService.verifyPin(providedPin)) {
      res.status(401).json({
        error: 'PIN bengkel diperlukan atau salah.',
        code: 'PIN_REQUIRED',
      });
      return;
    }

    next();
  };
}
