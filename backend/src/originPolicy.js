const developmentOrigins=new Set(['http://localhost:5173','http://127.0.0.1:5173']);

export function isAllowedApiOrigin(origin,requestOrigin){
 return !origin||origin===requestOrigin||developmentOrigins.has(origin);
}