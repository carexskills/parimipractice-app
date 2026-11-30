export default { async fetch(req, env) {
 const u=new URL(req.url);
 if(u.pathname==='/api/health'){ let d1=null; try{ await env.DB.exec("CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)"); await env.DB.prepare("INSERT OR REPLACE INTO meta (k,v) VALUES (?,?)").bind('ping', new Date().toISOString()).run(); d1=(await env.DB.prepare("SELECT v FROM meta WHERE k='ping'").first()); }catch(e){ d1='ERR '+e.message } return Response.json({ok:true, hasDB: !!env.DB, d1}); }
 return env.ASSETS.fetch(req); } };