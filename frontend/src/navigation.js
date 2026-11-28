export const routes = Object.freeze({login:'/',link:'/vincular-blackboard',failed:'/vinculacion-no-completada',limited:'/sesion'});
export function sessionRoute(authenticated,path){
 if(!authenticated)return routes.login;
 return [routes.link,routes.failed,routes.limited].includes(path)?path:routes.link;
}
export function transition(page,action){
 if(page===routes.link&&action==='skip')return {path:routes.failed,notice:true};
 if(page===routes.failed&&action==='continue')return {path:routes.limited,notice:true};
 if(page===routes.failed&&action==='exit')return {path:routes.link,notice:false};
 if(page===routes.limited&&action==='back')return {path:routes.link,notice:false};
 return null;
}
