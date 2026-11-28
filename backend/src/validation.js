export function validCredentials(code,password){return typeof code==='string'&&/^2023[0-9]{4}$/.test(code)&&typeof password==='string'&&password.trim().length>0;}
