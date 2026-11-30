import bcrypt from 'bcryptjs';
import {randomBytes} from 'node:crypto';
import {validCredentials} from './validation.js';

export const SESSION_LIFETIME = 8 * 60 * 60 * 1000;

export function createAuthService({
  repository,
  comparePassword = bcrypt.compare,
  generateToken = () => randomBytes(32).toString('hex'),
  now = Date.now,
  sessionLifetime = SESSION_LIFETIME,
}) {
  return {
    async login(code, password) {
      if (!validCredentials(code, password)) {
        return {status: 400, body: {message: 'Código o contraseña inválidos.'}};
      }

      const account = await repository.findUserByCode(code);
      if (!account || !await comparePassword(password, account.passwordHash)) {
        return {status: 401, body: {message: 'Código o contraseña incorrectos.'}};
      }

      const token = generateToken();
      const expiresAt = new Date(now() + sessionLifetime);
      await repository.createSession(token, account.idPerfil, expiresAt);

      const user = {...account};
      delete user.passwordHash;
      return {status: 200, token, body: {authenticated: true, user}};
    },
  };
}