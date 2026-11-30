import express from 'express';
import {z} from 'zod';
import {blackboardSyncService} from './blackboardSyncService.js';

const decisionSchema = z.object({decision: z.enum(['approve', 'reject'])}).strict();
const unavailableBody = {
  linked: false,
  error: 'BLACKBOARD_UNAVAILABLE',
  message: 'No se pudo conectar con Blackboard en este momento. Puedes continuar con la versión limitada e intentarlo más tarde.',
};

function sendBlackboardError(error, res, next) {
  if (error.code === 'BLACKBOARD_UNAVAILABLE' || error.status === 503) {
    return res.status(503).json(unavailableBody);
  }
  if (error.status >= 400 && error.status < 500) {
    return res.status(error.status).json({
      linked: false,
      error: 'BLACKBOARD_REQUEST_FAILED',
      message: 'No se pudo completar la solicitud de vinculación con Blackboard.',
    });
  }
  return next(error);
}

export function createBlackboardApiRouter({authorize, service = blackboardSyncService} = {}) {
  if (typeof authorize !== 'function') throw new TypeError('An authentication middleware is required.');
  const router = express.Router();

  router.post('/authorize', authorize, async (req, res, next) => {
    const parsed = decisionSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({message: 'Decisión de autorización inválida.'});
    if (req.user.rol !== 'ALUMNO') return res.status(403).json({message: 'Solo los alumnos pueden vincular una cuenta de Blackboard.'});
    try {
      if (parsed.data.decision === 'reject') return res.status(200).json(await service.reject(req.user));
      const result = await service.approve(req.user);
      return res.status(200).json({linked: true, user: result.user, synced: result.synced});
    } catch (error) {
      return sendBlackboardError(error, res, next);
    }
  });

  router.post('/sync', authorize, async (req, res, next) => {
    if (req.user.rol !== 'ALUMNO') return res.status(403).json({message: 'Solo los alumnos pueden sincronizar Blackboard.'});
    if (req.user.vinculadoBlackboard !== true) return res.status(409).json({linked: false, message: 'La cuenta de Blackboard todavía no está vinculada.'});
    try {
      const result = await service.sync(req.user);
      return res.status(200).json({linked: true, user: result.user, synced: result.synced});
    } catch (error) {
      return sendBlackboardError(error, res, next);
    }
  });

  return router;
}