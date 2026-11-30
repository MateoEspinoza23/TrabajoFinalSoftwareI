export function validCredentials(code,password){return typeof code==='string'&&/^(?:20[0-9]{6}|BIE[0-9]{4})$/.test(code)&&typeof password==='string'&&password.trim().length>0;}
