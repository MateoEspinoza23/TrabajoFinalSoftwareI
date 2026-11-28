import {test} from 'node:test';
import assert from 'node:assert/strict';
import {routes,sessionRoute,transition} from './navigation.js';
test('login válido conduce a vinculación',()=>assert.equal(sessionRoute(true,'/'),routes.link));
test('sin sesión no se accede a pantallas privadas',()=>{for(const path of Object.values(routes))assert.equal(sessionRoute(false,path),routes.login);});
test('Ahora no abre pantalla de fallo y aviso',()=>assert.deepEqual(transition(routes.link,'skip'),{path:routes.failed,notice:true}));
test('Continuar abre chat y aviso',()=>assert.deepEqual(transition(routes.failed,'continue'),{path:routes.limited,notice:true}));
test('Salir vuelve a vinculación sin aviso',()=>assert.deepEqual(transition(routes.failed,'exit'),{path:routes.link,notice:false}));
test('Vincular no tiene acción',()=>assert.equal(transition(routes.link,'connect'),null));
test('recarga conserva pantalla autorizada',()=>{for(const path of [routes.link,routes.failed,routes.limited])assert.equal(sessionRoute(true,path),path);});

test('Retorno del chat vuelve a vinculación',()=>assert.deepEqual(transition(routes.limited,'back'),{path:routes.link,notice:false}));
