import {test} from 'node:test';
import assert from 'node:assert/strict';
import {authenticatedRoute,routes,sessionRoute,transition} from './navigation.js';
test('login válido conduce a vinculación',()=>assert.equal(sessionRoute(true,'/'),routes.link));
test('alumno sin Blackboard comienza en vinculación',()=>assert.equal(authenticatedRoute({rol:'ALUMNO',vinculadoBlackboard:false}),routes.link));
test('alumno vinculado y Bienestar comienzan en el chat',()=>{assert.equal(authenticatedRoute({rol:'ALUMNO',vinculadoBlackboard:true}),routes.limited);assert.equal(authenticatedRoute({rol:'BIENESTAR',vinculadoBlackboard:false}),routes.limited);});
test('sin sesión no se accede a pantallas privadas',()=>{for(const path of Object.values(routes))assert.equal(sessionRoute(false,path),routes.login);});
test('Ahora no abre pantalla de fallo y aviso',()=>assert.deepEqual(transition(routes.link,'skip'),{path:routes.failed,notice:true}));
test('Continuar abre chat y aviso',()=>assert.deepEqual(transition(routes.failed,'continue'),{path:routes.limited,notice:true}));
test('Salir queda reservado para cerrar la sesión mediante API',()=>assert.equal(transition(routes.failed,'exit'),null));
test('Vincular abre la autorización de Blackboard',()=>assert.deepEqual(transition(routes.link,'connect'),{path:routes.authorize,notice:false}));
test('recarga conserva pantalla autorizada',()=>{for(const path of [routes.link,routes.authorize,routes.failed,routes.limited])assert.equal(sessionRoute(true,path),path);});

test('Retorno del chat vuelve a vinculación',()=>assert.deepEqual(transition(routes.limited,'back'),{path:routes.link,notice:false}));
