(() => {
"use strict";
const cfg=window.SUPABASE_CONFIG||{};
const {createClient}=window.supabase;
const sb=createClient(cfg.url,cfg.anonKey);
const $=id=>document.getElementById(id);
let user=null, profile=null, session=null, timer=null, announcement=null;
const fmt=n=>Number(n||0).toFixed(4);
function notice(text,error=false){
  const e=$("appMsg");e.textContent=text;e.className="notice"+(error?" error":"");e.classList.remove("hidden");
  setTimeout(()=>e.classList.add("hidden"),4500);
}
function authNotice(text,error=false){
  const e=$("authMsg");e.textContent=text;e.className="notice"+(error?" error":"");e.classList.remove("hidden");
}
function showTab(name){
  document.querySelectorAll(".tab-page").forEach(x=>x.classList.add("hidden"));
  $("tab-"+name).classList.remove("hidden");
  document.querySelectorAll(".tab").forEach(x=>x.classList.toggle("active",x.dataset.tab===name));
}
document.querySelectorAll(".tab").forEach(b=>b.onclick=()=>showTab(b.dataset.tab));
document.querySelectorAll("[data-jump]").forEach(b=>b.onclick=()=>showTab(b.dataset.jump));
$("toSignup").onclick=()=>{$("loginForm").classList.add("hidden");$("signupForm").classList.remove("hidden");};
$("toLogin").onclick=()=>{$("signupForm").classList.add("hidden");$("loginForm").classList.remove("hidden");};

$("loginForm").onsubmit=async e=>{
 e.preventDefault();
 const {error}=await sb.auth.signInWithPassword({email:$("loginEmail").value.trim(),password:$("loginPassword").value});
 if(error)authNotice(error.message,true);
};
$("signupForm").onsubmit=async e=>{
 e.preventDefault();
 const {data,error}=await sb.auth.signUp({email:$("signupEmail").value.trim(),password:$("signupPassword").value});
 if(error)return authNotice(error.message,true);
 if(data.user){
   const {error:rerr}=await sb.rpc("finish_signup",{p_username:$("signupUsername").value.trim(),p_referral_code:$("signupReferral").value.trim()||null});
   if(rerr)return authNotice(rerr.message,true);
 }
 authNotice("Account created. If email confirmation is enabled, check your inbox.");
};
$("logout").onclick=async()=>{await sb.auth.signOut();location.reload();};

async function loadProfile(){
 const {data,error}=await sb.from("profiles").select("*").eq("id",user.id).single();
 if(error)throw error;
 profile=data;
 $("userName").textContent=data.username;
 $("roleBadge").textContent=data.role.toUpperCase();
 $("balance").textContent=fmt(data.balance);$("walletBalance").textContent=fmt(data.balance);
 $("dailyRate").textContent=fmt(data.daily_rate);$("hashRate").textContent=fmt(Number(data.daily_rate)/24);
 $("referrals").textContent=data.referral_count||0;$("refCode").textContent=data.referral_code;
 if(data.role==="admin")$("adminTab").classList.remove("hidden");
}
async function loadSession(){
 const {data,error}=await sb.from("mining_sessions").select("*").eq("user_id",user.id).eq("status","active").order("started_at",{ascending:false}).limit(1);
 if(error)throw error;session=data?.[0]||null;renderSession();
}
function renderSession(){
 clearInterval(timer);
 if(!session){
   ["mineBadge","homeMineBadge"].forEach(id=>{$(id).textContent="IDLE";$(id).className="pill muted-pill"});
   $("mineStatus").textContent="No active session";$("mineTimer").textContent="—";$("homeMineText").textContent="Ready to start";$("homeMineTime").textContent="No active 24-hour session.";
   $("startMine").classList.remove("hidden");$("claimMine").classList.add("hidden");$("progress").style.width="0%";return;
 }
 $("startMine").classList.add("hidden");
 const start=new Date(session.started_at).getTime(),end=new Date(session.ends_at).getTime(),duration=end-start;
 const tick=()=>{
   const left=Math.max(0,end-Date.now()),done=Math.min(100,Math.max(0,(Date.now()-start)/duration*100));
   $("progress").style.width=done+"%";
   if(left<=0){
     $("mineBadge").textContent="READY";$("mineBadge").className="pill ready-pill";$("homeMineBadge").textContent="READY";$("homeMineBadge").className="pill ready-pill";
     $("mineStatus").textContent="Mining complete";$("mineTimer").textContent="Ready to claim";$("homeMineText").textContent="Reward ready";$("homeMineTime").textContent="Claim your 4 NFC reward.";
     $("claimMine").classList.remove("hidden");clearInterval(timer);return;
   }
   const s=Math.floor(left/1000),h=Math.floor(s/3600),m=Math.floor(s%3600/60),sec=s%60;
   const t=`${h}h ${String(m).padStart(2,"0")}m ${String(sec).padStart(2,"0")}s`;
   $("mineBadge").textContent="ACTIVE";$("mineBadge").className="pill active-pill";$("homeMineBadge").textContent="ACTIVE";$("homeMineBadge").className="pill active-pill";
   $("mineStatus").textContent="Mining in progress";$("mineTimer").textContent=t;$("homeMineText").textContent="Mining in progress";$("homeMineTime").textContent=t+" remaining.";
 };
 tick();timer=setInterval(tick,1000);
}
$("startMine").onclick=async()=>{
 $("startMine").disabled=true;
 const {data,error}=await sb.rpc("start_mining");
 $("startMine").disabled=false;
 if(error)return notice(error.message,true);
 session=data;renderSession();notice("Mining started. Come back after 24 hours to claim.");
};
$("claimMine").onclick=async()=>{
 $("claimMine").disabled=true;
 const {data,error}=await sb.rpc("claim_mining");
 $("claimMine").disabled=false;
 if(error)return notice(error.message,true);
 session=null;await loadProfile();await loadSession();await loadTransactions();notice("4 NFC has been credited to your wallet.");
};
async function loadTransactions(){
 const {data,error}=await sb.from("transactions").select("type,amount,status,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(50);
 if(error)throw error;
 const tb=$("transactions");tb.innerHTML="";
 if(!data.length){tb.innerHTML='<tr><td colspan="4" class="empty">No transactions yet.</td></tr>';return;}
 data.forEach(x=>{const tr=document.createElement("tr");tr.innerHTML=`<td>${x.type}</td><td>${fmt(x.amount)} NFC</td><td><span class="pill ${x.status==="completed"?"ready-pill":"muted-pill"}">${x.status}</span></td><td>${new Date(x.created_at).toLocaleString()}</td>`;tb.appendChild(tr);});
}
$("transferForm").onsubmit=async e=>{
 e.preventDefault();
 const wallet=$("recipientWallet").value.trim(),amount=Number($("transferAmount").value);
 const {error}=await sb.rpc("transfer_nfc",{p_recipient_wallet:wallet,p_amount:amount});
 if(error)return notice(error.message,true);
 $("transferForm").reset();await loadProfile();await loadTransactions();notice("Transfer completed.");
};
$("copyRef").onclick=async()=>{await navigator.clipboard.writeText($("refCode").textContent);notice("Referral code copied.");};

async function loadAdmin(){
 if(profile.role!=="admin")return;
 const {data,error}=await sb.from("profiles").select("username,wallet_address,balance,role").order("created_at",{ascending:false});
 if(error)return notice(error.message,true);
 const tb=$("users");tb.innerHTML="";
 data.forEach(x=>{const tr=document.createElement("tr");tr.innerHTML=`<td>${x.username}</td><td>${x.wallet_address}</td><td>${fmt(x.balance)}</td><td>${x.role}</td>`;tb.appendChild(tr);});
 const {data:a}=await sb.from("announcements").select("*").eq("active",true).order("created_at",{ascending:false}).limit(1);
 announcement=a?.[0]||null;if(announcement){$("announcementTitle").value=announcement.title;$("announcementText").value=announcement.body;}
}
async function adminBalance(direction){
 const wallet=$("adminWallet").value.trim(),amount=Number($("adminAmount").value);
 if(!wallet||amount<=0)return notice("Enter wallet and positive amount.",true);
 const {error}=await sb.rpc("admin_adjust_balance",{p_wallet:wallet,p_amount:amount,p_direction:direction});
 if(error)return notice(error.message,true);
 $("adminAmount").value="";await loadAdmin();notice("Balance updated.");
}
$("creditBtn").onclick=()=>adminBalance("credit");$("debitBtn").onclick=()=>adminBalance("debit");
$("saveAnnouncement").onclick=async()=>{
 const title=$("announcementTitle").value.trim(),body=$("announcementText").value.trim();
 const {error}=await sb.rpc("admin_save_announcement",{p_title:title,p_body:body});
 if(error)return notice(error.message,true);notice("Announcement saved.");
};

async function boot(){
 const {data}=await sb.auth.getSession();
 if(!data.session)return;
 user=data.session.user;
 $("authScreen").classList.add("hidden");$("appScreen").classList.remove("hidden");
 try{await loadProfile();await loadSession();await loadTransactions();await loadAdmin();}catch(e){notice(e.message||"Could not load account.",true);}
}
sb.auth.onAuthStateChange((event,s)=>{if(event==="SIGNED_OUT"){location.reload();}else if(s&&!user){setTimeout(boot,0);}});
boot();
})();