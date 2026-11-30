// App styles. Class tokens are written as .x-name and hashed per page load when "random IDs" is on
// (like CSS-modules / CSS-in-JS output in real apps), so tests cannot lean on class names.
export const CSS = String.raw`
:root{--ink:#0b1f33;--ink2:#41556b;--muted:#6b7d90;--line:#dfe6ee;--bg:#f3f6f9;--card:#fff;--pri:#0e7c86;--pri2:#0a5f67;--pri-50:#e6f4f5;--amb:#f2a541;--red:#c2410c;--red-50:#fdeee7;--grn:#15803d;--grn-50:#e7f6ec;--blu:#2563eb;--blu-50:#e8efff;--r:12px;--sh:0 1px 2px rgba(11,31,51,.06),0 4px 16px rgba(11,31,51,.06)}
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{font:14px/1.5 "Segoe UI",system-ui,-apple-system,Roboto,"Helvetica Neue",Arial,"Noto Sans",sans-serif;color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
a{color:var(--pri)}button,input,select,textarea{font:inherit;color:inherit}
:focus-visible{outline:3px solid #7cc4ca;outline-offset:2px}
h1,h2,h3{margin:0;line-height:1.25}h1{font-size:22px}h2{font-size:17px}h3{font-size:15px}
.x-shell{display:grid;grid-template-columns:248px 1fr;min-height:100vh}
.x-side{background:var(--ink);color:#c9d6e3;display:flex;flex-direction:column;position:sticky;top:0;height:100vh;overflow:auto}
.x-brand{display:flex;align-items:center;gap:10px;padding:18px 20px;color:#fff;font-weight:700;font-size:19px;letter-spacing:.2px;text-decoration:none}
.x-brand small{display:block;font-size:11px;font-weight:500;color:#8fb3c9;letter-spacing:.3px}
.x-nav{display:flex;flex-direction:column;padding:6px 10px;gap:2px}
.x-nav a{display:flex;align-items:center;gap:10px;color:#c9d6e3;text-decoration:none;padding:9px 12px;border-radius:9px;font-weight:500}
.x-nav a:hover{background:rgba(255,255,255,.06);color:#fff}.x-nav a[aria-current=page]{background:var(--pri);color:#fff}
.x-nav svg{width:18px;height:18px;flex:none;opacity:.9}
.x-navlabel{font-size:11px;text-transform:uppercase;letter-spacing:.8px;color:#6f8aa3;padding:14px 22px 4px}
.x-sidefoot{margin-top:auto;padding:14px 20px;font-size:12px;color:#7d95ab;border-top:1px solid rgba(255,255,255,.08)}
.x-main{display:flex;flex-direction:column;min-width:0}
.x-top{display:flex;align-items:center;gap:12px;padding:12px 28px;background:#fff;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:20}
.x-top h1{font-size:18px;flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.x-content{padding:24px 28px 32px;flex:1;min-width:0}
.x-foot{display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px;padding:12px 28px;border-top:1px solid var(--line);background:#fff;font-size:12px;color:var(--muted)}
.x-foot .x-disclaimer{flex:1;min-width:240px}
.x-iconbtn{position:relative;display:inline-grid;place-items:center;width:38px;height:38px;border-radius:10px;border:1px solid var(--line);background:#fff;cursor:pointer}
.x-iconbtn svg{width:18px;height:18px}.x-dot{position:absolute;top:-5px;right:-5px;background:var(--red);color:#fff;font-size:10px;font-weight:700;border-radius:9px;min-width:18px;height:18px;display:grid;place-items:center;padding:0 4px}
.x-user{display:flex;align-items:center;gap:10px;padding:4px 6px 4px 4px;border:1px solid var(--line);border-radius:12px;background:#fff}
.x-avatar{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;background:var(--pri-50);color:var(--pri2);font-weight:700;font-size:12px}
.x-user b{display:block;font-size:13px;line-height:1.1}.x-user span{font-size:11px;color:var(--muted);text-transform:capitalize}
.x-lang{display:inline-flex;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.x-lang button{border:0;background:#fff;padding:7px 10px;cursor:pointer;font-weight:600;font-size:12px}.x-lang button[aria-pressed=true]{background:var(--ink);color:#fff}
.x-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--line);background:#fff;border-radius:10px;padding:9px 14px;font-weight:600;cursor:pointer;white-space:nowrap;text-decoration:none;color:var(--ink)}
.x-btn:hover{border-color:#b8c7d6}.x-btn[disabled]{opacity:.55;cursor:not-allowed}
.x-primary{background:var(--pri);border-color:var(--pri);color:#fff}.x-primary:hover{background:var(--pri2);border-color:var(--pri2)}
.x-danger{color:var(--red);border-color:#f3c9b5}.x-ghost{border-color:transparent;background:transparent}
.x-sm{padding:6px 10px;font-size:12.5px;border-radius:8px}
.x-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--sh)}
.x-pad{padding:18px 20px}.x-cardhead{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 20px;border-bottom:1px solid var(--line)}
.x-grid{display:grid;gap:18px}.x-g2{grid-template-columns:repeat(2,minmax(0,1fr))}.x-g3{grid-template-columns:repeat(3,minmax(0,1fr))}.x-g4{grid-template-columns:repeat(4,minmax(0,1fr))}.x-g21{grid-template-columns:2fr 1fr}
.x-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.x-spread{justify-content:space-between}.x-stack{display:flex;flex-direction:column;gap:12px}
.x-muted{color:var(--muted)}.x-small{font-size:12.5px}.x-mt{margin-top:18px}.x-mb{margin-bottom:18px}
.x-kpi{padding:16px 18px}.x-kpi .x-label{font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.5px}
.x-kpi .x-value{font-size:26px;font-weight:700;margin-top:6px}.x-up{color:var(--grn);font-weight:600;font-size:12px}.x-down{color:var(--red);font-weight:600;font-size:12px}
.x-field{display:flex;flex-direction:column;gap:6px;min-width:0}.x-field label,.x-lbl{font-weight:600;font-size:12.5px;color:var(--ink2)}
.x-input,.x-select,.x-textarea{width:100%;border:1px solid #cbd6e1;border-radius:10px;padding:9px 12px;background:#fff;min-height:40px}
.x-input:focus,.x-select:focus,.x-textarea:focus{border-color:var(--pri);outline:3px solid rgba(14,124,134,.18)}
.x-textarea{min-height:96px;resize:vertical}.x-err{color:var(--red);font-size:12.5px;font-weight:500}
.x-badge{display:inline-flex;align-items:center;gap:6px;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;background:#eef2f6;color:var(--ink2);white-space:nowrap}
.x-b-green{background:var(--grn-50);color:var(--grn)}.x-b-red{background:var(--red-50);color:var(--red)}.x-b-blue{background:var(--blu-50);color:var(--blu)}.x-b-amber{background:#fdf3e1;color:#9a5b00}.x-b-teal{background:var(--pri-50);color:var(--pri2)}
.x-table{width:100%;border-collapse:collapse}.x-table th{text-align:left;font-size:12px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.4px;padding:10px 14px;border-bottom:1px solid var(--line);background:#f8fafc}
.x-table td{padding:11px 14px;border-bottom:1px solid #edf1f5;vertical-align:middle}.x-table tr:last-child td{border-bottom:0}
.x-tablewrap{overflow-x:auto}
.x-skel{background:linear-gradient(90deg,#edf1f5 25%,#f6f8fa 50%,#edf1f5 75%);background-size:200% 100%;animation:x-sh 1.3s infinite;border-radius:8px}
@keyframes x-sh{0%{background-position:200% 0}100%{background-position:-200% 0}}
.x-spinner{width:18px;height:18px;border:2.5px solid #cfe3e5;border-top-color:var(--pri);border-radius:50%;animation:x-spin .8s linear infinite;display:inline-block;vertical-align:middle}
@keyframes x-spin{to{transform:rotate(360deg)}}
.x-alert{display:flex;gap:12px;align-items:flex-start;padding:12px 14px;border-radius:10px;border:1px solid #f3c9b5;background:var(--red-50);color:#7c2d12}
.x-info{border-color:#bfdbfe;background:var(--blu-50);color:#1e3a8a}.x-okbox{border-color:#bbe5c8;background:var(--grn-50);color:#14532d}
.x-banner{display:flex;align-items:center;gap:16px;padding:16px 20px;border-radius:var(--r);color:#fff;background:linear-gradient(110deg,#0e7c86,#155e75)}
.x-banner.x-vb{background:linear-gradient(110deg,#0b1f33,#1d4e6b)}.x-banner p{margin:2px 0 0;opacity:.9}.x-banner .x-btn{margin-left:auto}
.x-toasts{position:fixed;right:20px;bottom:20px;display:flex;flex-direction:column;gap:10px;z-index:100}
.x-toast{background:var(--ink);color:#fff;padding:12px 16px;border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.2);max-width:360px;animation:x-in .25s ease-out}
.x-toast.x-t-err{background:#7c2d12}@keyframes x-in{from{transform:translateY(8px);opacity:0}}
.x-ratebar{position:fixed;top:0;left:50%;transform:translateX(-50%);background:#9a5b00;color:#fff;padding:8px 16px;border-radius:0 0 10px 10px;z-index:120;font-weight:600;font-size:13px}
.x-auth{min-height:100vh;display:grid;grid-template-columns:1.05fr 1fr;background:#fff}
.x-authart{background:radial-gradient(1200px 600px at -10% 120%,#15707a 0,#0b1f33 60%);color:#e6f1f6;padding:48px;display:flex;flex-direction:column;gap:28px}
.x-authart h2{font-size:30px;line-height:1.2;color:#fff;max-width:460px}.x-authart ul{margin:0;padding:0;list-style:none;display:grid;gap:12px;max-width:440px}
.x-authart li{display:flex;gap:10px;align-items:flex-start}.x-authart li::before{content:"";width:8px;height:8px;margin-top:7px;border-radius:50%;background:var(--amb);flex:none}
.x-authform{padding:48px;display:flex;flex-direction:column;justify-content:center;gap:18px;max-width:560px;width:100%;margin:0 auto}
.x-demo{border:1px dashed #b9cbd9;border-radius:12px;padding:12px 14px;background:#f8fbfc;overflow-x:auto}.x-dot[hidden]{display:none}.x-demo table{width:100%;font-size:12.5px;border-collapse:collapse}.x-demo td{padding:4px 6px}
.x-demo button{border:0;background:none;color:var(--pri);font-weight:600;cursor:pointer;padding:0}
.x-otp{display:flex;gap:10px}.x-otp input{width:48px;height:56px;text-align:center;font-size:22px;font-weight:700;border:1px solid #cbd6e1;border-radius:10px}
.x-inbox{position:fixed;right:20px;top:20px;width:340px;max-width:calc(100vw - 40px);background:#fff;border:1px solid var(--line);border-radius:14px;box-shadow:0 20px 50px rgba(11,31,51,.18);z-index:60;overflow:hidden}
.x-inbox header{display:flex;align-items:center;gap:8px;padding:10px 14px;background:#f8fafc;border-bottom:1px solid var(--line);font-weight:700;font-size:13px}
.x-mail{padding:12px 14px;border-bottom:1px solid #eef2f6}.x-mail b{display:block}.x-code{font-size:24px;font-weight:800;letter-spacing:4px;color:var(--pri2)}
.x-drawer{position:fixed;inset:0;background:rgba(11,31,51,.45);z-index:70;display:flex;justify-content:flex-end}
.x-drawerpanel{background:#fff;width:560px;max-width:100%;height:100%;overflow:auto;padding:24px;display:flex;flex-direction:column;gap:16px;animation:x-slide .2s ease-out}
@keyframes x-slide{from{transform:translateX(30px);opacity:.6}}
.x-modal{position:fixed;inset:0;background:rgba(11,31,51,.5);z-index:80;display:grid;place-items:center;padding:20px}
.x-modalpanel{background:#fff;border-radius:16px;width:640px;max-width:100%;max-height:92vh;overflow:auto;padding:22px;display:flex;flex-direction:column;gap:14px}
.x-slots{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.x-slot{border:1px solid #cbd6e1;background:#fff;border-radius:9px;padding:8px 6px;cursor:pointer;font-weight:600;font-size:13px}
.x-slot[aria-pressed=true]{background:var(--pri);color:#fff;border-color:var(--pri)}.x-slot[disabled]{opacity:.4;text-decoration:line-through;cursor:not-allowed}
.x-cal{border:1px solid var(--line);border-radius:12px;padding:12px;width:300px;background:#fff;box-shadow:var(--sh)}
.x-calgrid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center}.x-calgrid span{font-size:11px;color:var(--muted);font-weight:700}
.x-calgrid button{border:0;background:none;border-radius:8px;padding:7px 0;cursor:pointer}.x-calgrid button:hover:not([disabled]){background:var(--pri-50)}
.x-calgrid button[aria-selected=true]{background:var(--pri);color:#fff}.x-calgrid button[disabled]{color:#b9c5d1;cursor:not-allowed}
.x-tabs{display:flex;gap:4px;border-bottom:1px solid var(--line);margin-bottom:16px;overflow-x:auto}
.x-tabs button{border:0;background:none;padding:10px 14px;font-weight:600;color:var(--muted);border-bottom:2px solid transparent;cursor:pointer;white-space:nowrap}
.x-tabs button[aria-selected=true]{color:var(--pri2);border-color:var(--pri)}
.x-board{display:grid;grid-template-columns:repeat(4,minmax(220px,1fr));gap:14px;overflow-x:auto}
.x-col{background:#eaf0f5;border-radius:12px;padding:10px;min-height:420px;max-height:max(420px,calc(100vh - 260px));overflow-y:auto;display:flex;flex-direction:column;gap:8px;transition:background .15s}
.x-col.x-over{background:#d5ecee;outline:2px dashed var(--pri)}.x-colhead{display:flex;justify-content:space-between;align-items:center;padding:4px 6px 6px;font-weight:700}
.x-kcard{background:#fff;border:1px solid var(--line);border-radius:10px;padding:10px 12px;cursor:grab;box-shadow:0 1px 2px rgba(0,0,0,.04)}
.x-kcard.x-dragging{opacity:.5}.x-kcard b{display:block}
.x-vgrid{border:1px solid var(--line);border-radius:12px;background:#fff;overflow:hidden}
.x-vhead,.x-vrow{display:grid;grid-template-columns:110px 1.4fr 110px 50px 1fr 60px 1.3fr 90px 110px 1.2fr;align-items:center}
.x-vhead{background:#f8fafc;border-bottom:1px solid var(--line)}.x-vhead button{border:0;background:none;text-align:left;padding:10px 12px;font-size:11.5px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.4px;cursor:pointer}
.x-vbody{height:520px;overflow:auto;position:relative}.x-vrow{position:absolute;left:0;right:0;height:40px;border-bottom:1px solid #eef2f6;cursor:pointer}
.x-vrow:hover,.x-vrow:focus{background:#f2f8f9}.x-vrow>div{padding:0 12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.x-feed{display:flex;flex-direction:column;max-height:380px;overflow:auto}.x-feeditem{display:flex;gap:10px;padding:10px 16px;border-bottom:1px solid #eef2f6;animation:x-in .3s}
.x-feeditem time{color:var(--muted);font-size:12px;white-space:nowrap}
.x-live{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:var(--grn)}.x-live::before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor;animation:x-pulse 1.4s infinite}
@keyframes x-pulse{50%{opacity:.3}}
.x-drop{border:2px dashed #b9cbd9;border-radius:12px;padding:22px;text-align:center;background:#f8fbfc;transition:.15s}.x-drop.x-over{border-color:var(--pri);background:var(--pri-50)}
.x-preview{max-width:100%;max-height:160px;border-radius:8px;border:1px solid var(--line)}
.x-chat{display:flex;flex-direction:column;gap:10px;height:420px;overflow:auto;padding:16px;background:#f8fafc;border-radius:10px}
.x-msg{max-width:72%;padding:10px 12px;border-radius:12px;background:#fff;border:1px solid var(--line)}.x-msg.x-mine{align-self:flex-end;background:var(--pri);color:#fff;border-color:var(--pri)}
.x-msg small{display:block;opacity:.75;font-size:11px;margin-bottom:3px}
.x-video{aspect-ratio:16/9;border-radius:14px;background:radial-gradient(circle at 30% 30%,#1d4e6b,#0b1f33);display:grid;place-items:center;color:#cfe3ee;position:relative}
.x-steps{display:flex;gap:8px;flex-wrap:wrap}.x-step{flex:1;min-width:120px;padding:10px;border-radius:10px;background:#eef2f6;font-size:12.5px;font-weight:600;color:var(--muted)}.x-step.x-on{background:var(--pri-50);color:var(--pri2)}.x-step.x-done{background:var(--grn-50);color:var(--grn)}
.x-switch{position:relative;display:inline-flex;align-items:center;gap:8px;cursor:pointer;font-weight:600}
.x-switch input{appearance:none;width:38px;height:22px;border-radius:999px;background:#cbd6e1;position:relative;cursor:pointer;transition:.15s;margin:0}
.x-switch input::after{content:"";position:absolute;top:3px;left:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:.15s}
.x-switch input:checked{background:var(--red)}.x-switch input:checked::after{left:19px}.x-switch.x-teal input:checked{background:var(--pri)}
.x-chaospanel{position:fixed;left:50%;bottom:64px;transform:translateX(-50%);width:420px;max-width:calc(100vw - 30px);z-index:90;padding:18px}
.x-empty{padding:40px;text-align:center;color:var(--muted)}
.x-combo{position:relative}.x-listbox{position:absolute;left:0;right:0;top:100%;margin-top:4px;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:var(--sh);max-height:220px;overflow:auto;z-index:30;padding:4px}
.x-listbox [role=option]{padding:8px 10px;border-radius:8px;cursor:pointer}.x-listbox [role=option][aria-selected=true],.x-listbox [role=option]:hover{background:var(--pri-50)}
.x-iframe{width:100%;height:680px;border:1px solid var(--line);border-radius:12px;background:#fff}
.x-cmap td:nth-child(5){font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;color:#0a5f67}
.x-public{max-width:1180px;margin:0 auto;padding:28px 20px}
.x-chart{width:100%;height:280px;display:block}
.x-hide-sm{}.x-skip{position:absolute;left:-9999px;top:8px;z-index:200;background:#fff;padding:8px 12px;border-radius:8px}.x-skip:focus{left:8px}
@media (max-width:1100px){.x-g4{grid-template-columns:repeat(2,minmax(0,1fr))}.x-g3{grid-template-columns:repeat(2,minmax(0,1fr))}.x-g21{grid-template-columns:1fr}}
@media (max-width:860px){.x-shell{grid-template-columns:1fr}.x-side{position:static;height:auto}.x-nav{flex-direction:row;overflow-x:auto}.x-nav a{white-space:nowrap}.x-navlabel,.x-sidefoot{display:none}
.x-auth{grid-template-columns:1fr}.x-authart{padding:28px;display:none}.x-authform{padding:28px 20px}.x-g2,.x-g3,.x-g4{grid-template-columns:1fr}.x-content{padding:18px 14px}.x-top{padding:10px 14px}.x-hide-sm{display:none}
.x-otp input{width:42px;height:50px}.x-demo table{font-size:11.5px}.x-demo code{word-break:break-all}.x-slots{grid-template-columns:repeat(3,1fr)}.x-inbox{position:static;width:auto;margin:0 0 12px;box-shadow:none}}
.x-toast.x-t-out{animation:x-out .25s ease-in forwards}@keyframes x-out{to{transform:translateX(24px);opacity:0}}
.x-drawer.x-ghost,.x-modal.x-ghost{pointer-events:none;animation:x-fadeout .2s ease-in forwards}.x-drawer.x-ghost .x-drawerpanel{animation:x-slideout .2s ease-in forwards}.x-modal.x-ghost .x-modalpanel{min-height:240px;animation:x-popout .2s ease-in forwards}
@keyframes x-fadeout{to{opacity:0}}@keyframes x-slideout{to{transform:translateX(100%)}}@keyframes x-popout{to{transform:translateY(16px) scale(.97);opacity:0}}
.x-drawer:not(.x-ghost),.x-modal:not(.x-ghost){animation:x-fadein .18s ease-out}@keyframes x-fadein{from{opacity:0}}
.x-privacy{position:fixed;left:0;right:0;bottom:0;z-index:96;background:#0b1f33;color:#fff;padding:20px 28px;min-height:150px;display:flex;gap:20px;align-items:center;flex-wrap:wrap;box-shadow:0 -10px 30px rgba(0,0,0,.25);animation:x-up .35s ease-out}
.x-privacy h2{color:#fff;font-size:17px;margin:0 0 4px}.x-privacy p{margin:0;opacity:.9;max-width:720px}.x-privacy .x-pbtns{margin-left:auto;display:flex;gap:10px}.x-privacy .x-btn{min-width:110px}
.x-privacy fieldset{border:1px solid rgba(255,255,255,.3);border-radius:10px;padding:10px 14px;margin:10px 0 0;display:flex;gap:16px;flex-wrap:wrap}.x-privacy legend{padding:0 6px}
.x-privacy.x-p-out{animation:x-downout .3s ease-in forwards;pointer-events:none}@keyframes x-up{from{transform:translateY(100%)}}@keyframes x-downout{to{transform:translateY(100%)}}
.x-campaign{position:fixed;inset:0;z-index:95;background:rgba(11,31,51,.55);display:grid;place-items:center;padding:20px;animation:x-fadein .3s ease-out}
.x-campaignpanel{background:#fff;border-radius:18px;width:460px;max-width:100%;padding:26px;box-shadow:0 30px 80px rgba(0,0,0,.35);animation:x-pop .45s cubic-bezier(.2,.8,.2,1)}
.x-campaignpanel h2{font-size:22px;margin:0 0 8px}.x-campaignpanel .x-art{height:90px;border-radius:12px;background:linear-gradient(110deg,#0e7c86,#155e75);margin-bottom:16px;display:grid;place-items:center;color:#fff;font-size:34px}
@keyframes x-pop{from{transform:translateY(60px) scale(.96);opacity:0}}
.x-campaign.x-c-out{animation:x-fadeout .25s ease-in forwards;pointer-events:none}
.x-charttip{position:absolute;z-index:5;background:#0b1f33;color:#fff;font-size:12px;padding:4px 8px;border-radius:6px;pointer-events:none;white-space:nowrap}
.x-planner{border:1px solid var(--line);border-radius:12px;background:#fff;user-select:none;display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(9,auto);grid-auto-flow:column}.x-pslot{display:grid;grid-template-columns:72px 1fr}.x-pslot:nth-child(-n+9){border-right:1px solid var(--line)}.x-ptime{padding:0 10px;height:42px;display:flex;align-items:center;font-size:12px;color:var(--muted);border-bottom:1px solid #eef2f6}.x-plane{min-height:42px;border-bottom:1px solid #eef2f6;border-left:1px solid #eef2f6;position:relative;display:flex;gap:6px;align-items:center;padding:0 8px}.x-plane.x-ptarget{background:var(--pri-50);outline:2px dashed var(--pri)}
.x-pcard{background:#fff;border:1px solid #cbd6e1;border-left:4px solid var(--pri);border-radius:8px;padding:3px 30px 3px 10px;font-size:12.5px;white-space:nowrap;overflow:visible;text-overflow:ellipsis;cursor:grab;position:relative;touch-action:none;max-width:260px}.x-pcard:focus{outline:3px solid rgba(14,124,134,.35)}.x-pcard.x-pgrab{opacity:.85;box-shadow:0 8px 24px rgba(0,0,0,.18);cursor:grabbing;z-index:20}.x-pmore{position:absolute;right:4px;top:3px;visibility:hidden}.x-pcard:hover .x-pmore,.x-pcard:focus-within .x-pmore{visibility:visible}.x-pmenu{position:absolute;right:0;top:100%;z-index:30;background:#fff;border:1px solid var(--line);border-radius:10px;box-shadow:var(--sh);display:flex;flex-direction:column;min-width:190px;padding:4px}.x-pmenu button{border:0;background:none;text-align:left;padding:8px 10px;border-radius:6px;cursor:pointer}.x-pmenu button:hover,.x-pmenu button:focus{background:var(--pri-50)}
`;
