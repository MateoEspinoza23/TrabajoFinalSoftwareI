export const routes = Object.freeze({login:'/',link:'/vincular-blackboard',authorize:'/autorizar-blackboard',failed:'/vinculacion-no-completada',limited:'/sesion'});
export function authenticatedRoute(user){
 if((user&&user.rol!=='ALUMNO')||user?.vinculadoBlackboard===true)return routes.limited;
 return routes.link;
}
export function sessionRoute(authenticated,path,user=null){
 if(!authenticated)return routes.login;
 return [routes.link,routes.authorize,routes.failed,routes.limited].includes(path)?path:authenticatedRoute(user);
}
export function transition(page,action){
 if(page===routes.link&&action==='skip')return {path:routes.failed,notice:true};
 if(page===routes.link&&action==='connect')return {path:routes.authorize,notice:false};
 if(page===routes.failed&&action==='continue')return {path:routes.limited,notice:true};
 if(page===routes.limited&&action==='back')return {path:routes.link,notice:false};
 return null;
}
