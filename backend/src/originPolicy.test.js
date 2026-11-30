import test from 'node:test';
import assert from 'node:assert/strict';
import {isAllowedApiOrigin} from './originPolicy.js';

test('allows same-origin production requests and local Vite development origins',()=>{
 assert.equal(isAllowedApiOrigin('https://managerai.onrender.com','https://managerai.onrender.com'),true);
 assert.equal(isAllowedApiOrigin('http://localhost:5173','http://localhost:3001'),true);
 assert.equal(isAllowedApiOrigin('http://127.0.0.1:5173','http://localhost:3001'),true);
 assert.equal(isAllowedApiOrigin(undefined,'https://managerai.onrender.com'),true);
});

test('rejects cross-origin production requests',()=>{
 assert.equal(isAllowedApiOrigin('https://attacker.example','https://managerai.onrender.com'),false);
});