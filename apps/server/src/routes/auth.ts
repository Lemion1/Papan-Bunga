import { Router } from 'express';
import { extractRequestPin, type AuthService } from '../services/authService.js';

export function createAuthRouter(authService: AuthService): Router {
  const router = Router();

  router.get('/status', (req, res, next) => {
    try {
      const status = authService.getStatus(extractRequestPin(req));
      res.status(200).json(status);
    } catch (error) {
      next(error);
    }
  });

  router.post('/verify', (req, res, next) => {
    try {
      const body = (req.body ?? {}) as { pin?: string };
      const pin = typeof body.pin === 'string' ? body.pin.trim() : extractRequestPin(req);
      if (!authService.verifyPin(pin)) {
        res.status(401).json({
          error: 'PIN bengkel salah.',
          code: 'PIN_REQUIRED',
        });
        return;
      }
      res.status(200).json({
        ok: true,
        status: authService.getStatus(pin),
      });
    } catch (error) {
      next(error);
    }
  });

  router.put('/pin', (req, res, next) => {
    try {
      const body = (req.body ?? {}) as { currentPin?: string; newPin?: string };
      const currentPin =
        typeof body.currentPin === 'string' ? body.currentPin : extractRequestPin(req);
      const status = authService.setPin({
        currentPin,
        newPin: typeof body.newPin === 'string' ? body.newPin : '',
      });
      res.status(200).json({ status });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/pin', (req, res, next) => {
    try {
      const body = (req.body ?? {}) as { currentPin?: string };
      const currentPin =
        typeof body.currentPin === 'string' ? body.currentPin : extractRequestPin(req);
      const status = authService.disablePin(currentPin);
      res.status(200).json({ status });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
