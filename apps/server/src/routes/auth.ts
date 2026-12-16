import { Router } from 'express';
import {
  extractRequestAuth,
  getClientIp,
  type AuthService,
} from '../services/authService.js';
import { HttpError } from '../httpError.js';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  router.get('/status', (req, res, next) => {
    try {
      const status = authService.getStatus(extractRequestAuth(req));
      res.status(200).json(status);
    } catch (error) {
      next(error);
    }
  });

  router.post('/verify', (req, res, next) => {
    try {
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

      const body = (req.body ?? {}) as { pin?: string };
      const { pin: authPin } = extractRequestAuth(req);
      const pin = typeof body.pin === 'string' ? body.pin.trim() : authPin;

      if (!authService.verifyPin(pin)) {
        authService.recordFailedAttempt(ip);
        res.status(401).json({
          error: 'PIN bengkel salah.',
          code: 'PIN_REQUIRED',
        });
        return;
      }

      authService.resetAttempts(ip);
      const token = authService.isPinEnabled() ? authService.issueSessionToken() : undefined;
      res.status(200).json({
        ok: true,
        token,
        status: {
          ...authService.getStatus({ pin }),
          authenticated: true,
        },
      });
    } catch (error) {
      next(error);
    }
  });

  router.put('/pin', (req, res, next) => {
    const ip = getClientIp(req);
    try {
      const rate = authService.checkRateLimit(ip);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Terlalu banyak percobaan PIN salah. Coba lagi dalam ${Math.ceil(rate.retryAfterSeconds / 60)} menit.`,
          code: 'RATE_LIMITED',
          retryAfterSeconds: rate.retryAfterSeconds,
        });
        return;
      }

      const body = (req.body ?? {}) as { currentPin?: string; newPin?: string };
      const { pin: authPin } = extractRequestAuth(req);
      const currentPin = typeof body.currentPin === 'string' ? body.currentPin : authPin;
      const status = authService.setPin({
        currentPin,
        newPin: typeof body.newPin === 'string' ? body.newPin : '',
      });
      authService.resetAttempts(ip);
      const token = authService.issueSessionToken();
      res.status(200).json({ status, token });
    } catch (error) {
      if (error instanceof HttpError && error.statusCode === 401) {
        authService.recordFailedAttempt(ip);
      }
      next(error);
    }
  });

  router.delete('/pin', (req, res, next) => {
    const ip = getClientIp(req);
    try {
      const rate = authService.checkRateLimit(ip);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Terlalu banyak percobaan PIN salah. Coba lagi dalam ${Math.ceil(rate.retryAfterSeconds / 60)} menit.`,
          code: 'RATE_LIMITED',
          retryAfterSeconds: rate.retryAfterSeconds,
        });
        return;
      }

      const body = (req.body ?? {}) as { currentPin?: string };
      const { pin: authPin } = extractRequestAuth(req);
      const currentPin = typeof body.currentPin === 'string' ? body.currentPin : authPin;
      const status = authService.disablePin(currentPin);
      authService.resetAttempts(ip);
      res.status(200).json({ status });
    } catch (error) {
      if (error instanceof HttpError && error.statusCode === 401) {
        authService.recordFailedAttempt(ip);
      }
      next(error);
    }
  });

  return router;
}
