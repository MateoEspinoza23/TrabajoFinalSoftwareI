import {randomBytes} from 'node:crypto';
import express from 'express';
import {createMockBlackboardRepository} from './mockBlackboardRepository.js';

const CODE_LIFETIME_MS = 5 * 60 * 1000;
const TOKEN_LIFETIME_MS = 8 * 60 * 60 * 1000;
const outageMessage = 'Servicio de Blackboard temporalmente no disponible.';

export function createMockBlackboardRouter({repository = createMockBlackboardRepository(), now = Date.now} = {}) {
  const router = express.Router();
  const issuedTokens = new Map();

  router.use((req, res, next) => {
    if (process.env.BLACKBOARD_SIMULATE_OUTAGE?.toLowerCase() === 'true') {
      return res.status(503).json({message: outageMessage});
    }
    return next();
  });

  router.post('/oauth/authorize', async (req, res) => {
    const codigoAlumno = req.body?.codigoAlumno;
    if (typeof codigoAlumno !== 'string' || !/^20[0-9]{6}$/.test(codigoAlumno)) {
      return res.status(400).json({message: 'Código de alumno inválido.'});
    }
    const student = await repository.findStudent(codigoAlumno);
    if (!student) return res.status(404).json({message: 'No se encontró al alumno en Blackboard.'});

    const code = randomBytes(32).toString('hex');
    const expiresAt = new Date(now() + CODE_LIFETIME_MS);
    await repository.createAuthorizationCode({
      code,
      codigoAlumno,
      redirectUri: `${req.protocol}://${req.get('host')}/mock-blackboard/oauth/callback`,
      expiresAt,
    });
    return res.status(200).json({code, expiresAt: expiresAt.toISOString()});
  });

  router.post('/oauth/token', async (req, res) => {
    const {code, codigoAlumno} = req.body || {};
    if (typeof code !== 'string' || !code || typeof codigoAlumno !== 'string' || !/^20[0-9]{6}$/.test(codigoAlumno)) {
      return res.status(400).json({message: 'Código de autorización inválido.'});
    }
    const authorization = await repository.consumeAuthorizationCode(code, codigoAlumno);
    if (!authorization) return res.status(400).json({message: 'El código de autorización expiró, no existe o ya fue utilizado.'});

    const accessToken = randomBytes(32).toString('hex');
    issuedTokens.set(accessToken, {codigoAlumno, expiresAt: now() + TOKEN_LIFETIME_MS});
    return res.status(200).json({
      accessToken,
      tokenType: 'Bearer',
      scope: 'courses grades schedules materials',
    });
  });

  router.get('/api/students/:codigoAlumno/academic-data', async (req, res) => {
    const authorizationHeader = req.get('authorization') || '';
    const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader);
    if (!match) return res.status(401).json({message: 'Se requiere un token Bearer válido.'});
    const issued = issuedTokens.get(match[1]);
    if (!issued || issued.expiresAt <= now() || issued.codigoAlumno !== req.params.codigoAlumno) {
      return res.status(401).json({message: 'El token Bearer es inválido o expiró.'});
    }

    const data = await repository.getAcademicData(req.params.codigoAlumno);
    if (!data.student) return res.status(404).json({message: 'No se encontró al alumno en Blackboard.'});
    return res.status(200).json(data);
  });

  return router;
}

export const mockBlackboardRouter = createMockBlackboardRouter();