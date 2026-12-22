/* 四国めたんのポップ解説（音声：VOICEVOX 四国めたん）
   - まとめページの「ポップ解説」：声に合わせて板書・図・語句カードが出る。途中に3択の問い。1単元に数本ある
   - 点線の語句・化学式や赤字をタップ：意味が小さなポップで出る
   台本データは kaisetsu.js の window.KAISETSU・window.GOKU（koe/tools/build_koe.py で作る） */
(function(){
"use strict";
var K=window.KAISETSU||{},RATES=[[1,"ふつう"],[0.8,"ゆっくり"],[1.25,"はやい"]],RKEY="kogen_riron_koe_rate",DKEY="kogen_yuuki_koe_done";
var UMAP={};UNITS.forEach(function(u){UMAP[u.id]=u;});
var DIC={};(window.GOKU||[]).forEach(function(g){DIC[g[0]]={m:g[1],d:g[2]};});
var heard={};try{heard=JSON.parse(localStorage.getItem(DKEY))||{};}catch(e){}
function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;}
function esc(t){return String(t).replace(/&/g,"&amp;").replace(/</g,"&lt;");}
function shuffle(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}
function meaning(t){return t.length>1?t[1]:DIC[t[0]]?DIC[t[0]].m:"";}
var rate=0;try{rate=+localStorage.getItem(RKEY)||0;}catch(e){}
if(!RATES[rate])rate=0;

/* ---- 大きなポップ ---- */
var openNow=null;
function open(uid,n){
  n=n||0;
  var L0=K[uid],p=L0&&L0[n],u=UMAP[uid];if(!p||!u||openNow)return;
  var S=p.s;
  hideTip();
  var back=document.activeElement,ov=el("div","kov"),P=el("div","kpop");
  P.setAttribute("role","dialog");P.setAttribute("aria-modal","true");P.setAttribute("aria-label",p.t+"のポップ解説");
  P.innerHTML='<div class="khd"><div class="kava">めたん</div><div class="ktt">'+u.icon+" "+p.t+'<small>'+u.name+"　"+(n+1)+" / "+L0.length+'本目</small></div><button class="kbtn g" data-x>✕ 閉じる</button></div>'+
    '<div class="kscroll"><div class="kboard"></div><div class="kfig"></div><div class="kterms"></div><div class="kqa" aria-live="polite"></div><div class="klast"></div></div>'+
    '<div class="kft"><div class="ksub"></div><div class="kline"><b></b></div><div class="kctl"><button class="kbtn" data-p>▶ 再生</button><button class="kbtn g" data-b>◀ 前</button><button class="kbtn g" data-n>次 ▶</button><button class="kbtn g" data-r></button><span class="kno"></span></div><div class="kcredit">音声：VOICEVOX 四国めたん</div></div>';
  ov.appendChild(P);document.body.appendChild(ov);document.body.style.overflow="hidden";
  function $(s){return P.querySelector(s);}
  var scr=$(".kscroll"),bd=$(".kboard"),fig=$(".kfig"),tm=$(".kterms"),qa=$(".kqa"),last=$(".klast"),sub=$(".ksub"),bar=$(".kline b"),pb=$("[data-p]");
  var au=new Audio(),cur=0,playing=false,waiting=false,ended=false,solved={},token=0,timer=0;
  au.preload="auto";
  function src(i){return "koe/audio/"+p.id+"_"+i+".mp3?v="+S[i].v;}
  function setPlay(on){playing=on;P.classList.toggle("play",on);pb.textContent=on?"⏸ 一時停止":(ended&&cur===S.length-1?"↻ もう一度":"▶ 再生");}
  function subtitle(p){var t=S[cur].say,n=Math.round(t.length*p);sub.innerHTML=esc(t.slice(0,n))+'<span class="rest">'+esc(t.slice(n))+"</span>";bar.style.width=Math.round(p*100)+"%";}
  function stop(){token++;clearTimeout(timer);au.pause();if(window.speechSynthesis)speechSynthesis.cancel();}
  function terms(upto){var seen={},r=[];for(var i=0;i<=upto;i++)(S[i].t||[]).forEach(function(t){if(!seen[t[0]]){seen[t[0]]=1;r.push([t[0],meaning(t)]);}});return r;}
  function draw(){
    var L=[],i,f="",s=S[cur];
    for(i=0;i<=cur;i++){if(S[i].clr){L=[];f="";}if(S[i].b)L.push([S[i].b,i]);if(S[i].f)f=S[i].f;}
    bd.innerHTML=L.map(function(x){return '<div class="kln'+(x[1]===cur?" now pop":"")+'">'+x[0]+"</div>";}).join("");
    var F=f&&FIG[f]&&FIG[f].a;
    if(!F)fig.innerHTML="";
    else if(fig.getAttribute("data-f")!==f||!fig.firstChild){
      fig.innerHTML="";var im=el("img");im.src=F;im.alt="説明の図";im.title="タップすると大きく見られます";
      im.onclick=function(){var z=el("div","zoomov");var zi=el("img");zi.src=F;zi.alt="拡大図";z.appendChild(zi);z.appendChild(el("button","btn zclose","閉じる"));z.style.zIndex=99;z.onclick=function(){z.remove();};document.body.appendChild(z);};
      fig.appendChild(im);
    }
    fig.setAttribute("data-f",f);
    tm.innerHTML=(s.t||[]).map(function(t){return '<div class="kcard"><b>'+t[0]+"</b>"+meaning(t)+"</div>";}).join("");
    qa.innerHTML="";last.innerHTML="";
    if(cur===S.length-1)finish();
    $(".kno").textContent=(cur+1)+" / "+S.length;
    $("[data-b]").disabled=cur===0;$("[data-n]").disabled=cur===S.length-1;
    focusNow();
    var im0=fig.querySelector("img");if(im0&&!im0.complete)im0.addEventListener("load",focusNow);
  }
  /* いま話しているところ（語句カード・図・板書の最後の行）が見える位置まで動かす */
  function focusNow(){
    var s=S[cur],to=s.t?tm:s.f?fig:bd.lastChild;
    scr.scrollTop=0;
    if(to&&scr.scrollHeight>scr.clientHeight)scr.scrollTop=Math.max(0,Math.min(to.offsetTop-scr.offsetTop-8,to.offsetTop+to.offsetHeight-scr.offsetTop-scr.clientHeight+8));
  }
  function finish(){
    var r=terms(S.length-1);
    last.innerHTML=(r.length?'<div class="ktbl"><h3>📋 この解説の重要語句</h3><table><tbody>'+r.map(function(x){return "<tr><th>"+x[0]+"</th><td>"+x[1]+"</td></tr>";}).join("")+"</tbody></table></div>":"")+
      '<div class="kend">'+(L0[n+1]?'<button class="kbtn" data-next>▶ 次の解説：'+L0[n+1].t+'</button>':"")+'<button class="kbtn'+(L0[n+1]?" g":"")+'" data-red>🟥 赤シートで確かめる</button><button class="kbtn g" data-quiz>✏️ この単元のクイズ</button></div>';
    var nx=last.querySelector("[data-next]");if(nx)nx.onclick=function(){close();open(uid,n+1);};
    last.querySelector("[data-red]").onclick=function(){close();window.YUUKI.go("study",{u:uid});};
    last.querySelector("[data-quiz]").onclick=function(){close();window.YUUKI.go("quiz",{u:uid});};
  }
  function ask(){
    var q=S[cur].q;waiting=true;setPlay(false);
    var b=el("div","kq",'<div class="kask">🤔 '+q.ask+'</div><div class="kopts"></div><div class="kmsg"></div>'),box=b.querySelector(".kopts"),msg=b.querySelector(".kmsg");
    shuffle([0,1,2]).forEach(function(i){
      var o=el("button","",q.opts[i]);
      o.onclick=function(){
        if(!waiting)return;
        if(i===0){o.className="ok";msg.className="kmsg ok";msg.textContent="⭕ 正解です！";waiting=false;solved[cur]=1;var t=++token;timer=setTimeout(function(){if(t===token)go(cur+1,true);},1100);}
        else{o.className="ng";msg.className="kmsg";msg.innerHTML="💡 "+q.hint;}
      };
      box.appendChild(o);
    });
    qa.innerHTML="";qa.appendChild(b);
    b.scrollIntoView({block:"nearest"});
  }
  function done(){
    ended=true;subtitle(1);
    if(S[cur].q&&!solved[cur]){ask();return;}
    if(cur<S.length-1){var t=token;timer=setTimeout(function(){if(t===token)go(cur+1,true);},550);}
    else{setPlay(false);heard[p.id]=1;try{localStorage.setItem(DKEY,JSON.stringify(heard));}catch(e){}marks();}
  }
  /* mp3 が読めないときは、ブラウザの読み上げで代わりに話す */
  function fallback(){
    var t=token,fin=function(){if(t===token)done();};
    if(!window.speechSynthesis){timer=setTimeout(fin,Math.max(2000,S[cur].say.length*160));return;}
    var x=new SpeechSynthesisUtterance(S[cur].say);x.lang="ja-JP";x.rate=RATES[rate][0];x.onend=fin;x.onerror=fin;window.__koeU=x;
    timer=setTimeout(function(){if(t===token){speechSynthesis.resume();speechSynthesis.speak(x);}},120);
  }
  function play(fresh){
    var t=++token;ended=false;setPlay(true);
    if(fresh){au.src=src(cur);subtitle(0);}
    au.playbackRate=RATES[rate][0];
    au.onended=function(){if(t===token)done();};
    au.onerror=function(){if(t===token)fallback();};
    var pr=au.play();
    if(pr&&pr.catch)pr.catch(function(e){if(t!==token)return;if(e&&e.name==="NotAllowedError"){token++;setPlay(false);}});
    if(fresh&&S[cur+1]){var n=new Audio();n.preload="auto";n.src=src(cur+1);}
  }
  function go(i,auto){
    if(i<0||i>=S.length)return;
    stop();cur=i;waiting=false;ended=false;draw();
    if(auto)play(true);
    else{au.src=src(cur);subtitle(1);setPlay(false);if(S[cur].q&&!solved[cur])ask();}
  }
  au.ontimeupdate=function(){if(playing&&au.duration)subtitle(Math.min(1,au.currentTime/au.duration*1.06));};
  pb.onclick=function(){
    if(playing){stop();setPlay(false);return;}
    if(ended&&cur===S.length-1){solved={};go(0,true);return;}
    if(waiting){qa.firstChild&&qa.firstChild.scrollIntoView({block:"nearest"});go(cur,true);return;}
    play(!(au.src&&au.currentTime>0&&!au.ended));
  };
  $("[data-b]").onclick=function(){go(cur-1,playing);};
  $("[data-n]").onclick=function(){go(cur+1,playing||waiting);};
  function rlabel(){$("[data-r]").textContent="速さ："+RATES[rate][1];}
  $("[data-r]").onclick=function(){rate=(rate+1)%RATES.length;try{localStorage.setItem(RKEY,rate);}catch(e){}au.playbackRate=RATES[rate][0];rlabel();};
  function key(e){
    if(e.key==="Escape"){var z=document.querySelector(".zoomov");if(z)z.remove();else close();}
    else if(e.key==="Tab"){var f=[].filter.call(P.querySelectorAll("button"),function(b){return !b.disabled;}),a=f[0],z2=f[f.length-1];
      if(e.shiftKey&&document.activeElement===a){e.preventDefault();z2.focus();}else if(!e.shiftKey&&document.activeElement===z2){e.preventDefault();a.focus();}}
  }
  function close(){stop();au.removeAttribute("src");ov.remove();document.body.style.overflow="";document.removeEventListener("keydown",key);openNow=null;if(back&&back.isConnected)back.focus();}
  $("[data-x]").onclick=close;ov.onclick=function(e){if(e.target===ov)close();};
  document.addEventListener("keydown",key);
  openNow={close:close};rlabel();pb.focus();go(0,true);
}

/* ---- 語句・化学式の小さなポップ ---- */
/* 1字の語は、ほかの言葉の一部に当たりやすいので、本文には印をつけない */
var WORDS=Object.keys(DIC).filter(function(w){return w.length>1;}).sort(function(a,b){return b.length-a.length;});
var RE=WORDS.length?new RegExp(WORDS.map(function(w){return w.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");}).join("|"),"g"):null;
/* もっと長い名前や式の一部には当てない（シクロブタン の ブタン、酢酸カルシウム の 酢酸、C₂H₄O₂ の C₂H₄ など） */
var SUB=/[A-Za-z₀-₉⁰¹²³⁴-⁹⁺⁻]/;
var KANA=/[ァ-ヺー]/;
function whole(t,i,w){
  var a=t.charAt(i-1),b=t.charAt(i+w.length);
  if(KANA.test(w.charAt(0))&&KANA.test(a))return false;
  if(w.slice(-1)==="化"&&b==="合")return false; /* ニトロ化合物 の ニトロ化 */
  if((KANA.test(w.slice(-1))||w.slice(-1)==="酸")&&KANA.test(b))return false;
  if(!/[A-Za-z]/.test(w))return true;
  return !(a&&/[A-Za-z₀-₉)\]]/.test(a))&&!(b&&(SUB.test(b)||b==="("||(b===")"&&/[₀-₉]/.test(t.charAt(i+w.length+1)))||(b==="・"&&/[0-9½H]/.test(t.charAt(i+w.length+1)))));
}
function each(t,fn){var m;if(!RE)return;RE.lastIndex=0;while(m=RE.exec(t)){if(whole(t,m.index,m[0]))fn(m[0],m.index);else RE.lastIndex=m.index+1;}}
/* 赤字の中から、説明のある語をさがす（ぴったり → 最初に出てくる語） */
function find(t){if(DIC[t])return t;var r="";each(t,function(w){if(!r)r=w;});return r;}
var tip=null;
function hideTip(){if(tip){tip.remove();tip=null;}}
function showTip(w){
  var x=DIC[w];hideTip();if(!x)return;
  tip=el("div","ktip",'<b>💬 '+w+'</b><div class="km">'+x.m+'</div><div class="kd">'+x.d+'</div><button aria-label="説明を閉じる">✕</button>');
  tip.setAttribute("role","status");tip.querySelector("button").onclick=hideTip;
  document.body.appendChild(tip);
}
function mark(root){
  var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),n,list=[],seen={};
  while(n=w.nextNode())if(!n.parentNode.closest(".kterm,.cz,button"))list.push(n);
  list.forEach(function(n){
    var t=n.nodeValue,i=0,f=null;
    each(t,function(x,at){
      if(seen[x])return;
      seen[x]=1;f=f||document.createDocumentFragment();
      f.appendChild(document.createTextNode(t.slice(i,at)));
      var s=el("span","kterm");s.textContent=x;s.tabIndex=0;s.setAttribute("role","button");f.appendChild(s);i=at+x.length;
    });
    if(f){f.appendChild(document.createTextNode(t.slice(i)));n.parentNode.replaceChild(f,n);}
  });
}
var uidNow="";
/* 語句は反応式パネルの中にもあるので、パネルの開閉より先に受けとる（capture） */
document.addEventListener("click",function(e){
  var k=e.target.closest&&e.target.closest(".kterm");
  if(k){e.stopPropagation();showTip(k.textContent);}
},true);
document.addEventListener("keydown",function(e){
  if(e.key==="Escape")hideTip();
  if((e.key==="Enter"||e.key===" ")&&e.target.classList&&e.target.classList.contains("kterm")){e.preventDefault();e.stopPropagation();showTip(e.target.textContent);}
},true);
document.addEventListener("click",function(e){
  var t=e.target.closest?e.target:null;if(!t)return;
  var c=t.closest(".cz");
  /* 赤字は、開いたときだけ説明を出す（本体の開閉のあとに調べる） */
  if(c&&uidNow&&c.closest("#main")){setTimeout(function(){var w=find(c.textContent.trim());if(w&&c.classList.contains("open"))showTip(w);else hideTip();},0);return;}
  if(tip&&!t.closest(".ktip"))hideTip();
});

/* 聞き終わった解説に印をつける */
function marks(){[].forEach.call(document.querySelectorAll(".klist [data-n]"),function(b){b.classList.toggle("done",!!heard[b.getAttribute("data-id")]);});}

/* ---- 本体(index.html)から呼ばれる入口 ---- */
window.KOE={
  has:function(uid){return !!K[uid];},
  open:open,
  /* まとめページを描いたあと */
  study:function(m,uid){
    uidNow=uid;hideTip();
    var h=m.querySelector(".uhead");
    if(h&&K[uid]){
      var b=el("div","kbar",'<div class="kava">めたん</div><div class="kt">🔊 四国めたんのポップ解説<small>声に合わせて、黒板・図・大事な言葉がポップで出ます。聞きたいところを選んでください。</small></div><div class="klist">'+
        K[uid].map(function(p,n){return '<button data-n="'+n+'" data-id="'+p.id+'"><span class="kn">▶ '+(n+1)+'</span>'+p.t+'<span class="kd">✓ 聞いた</span></button>';}).join("")+
        '</div><div class="khow">👆 点線の言葉や化学式をタップすると、意味が出ます</div><div class="kcredit">音声：VOICEVOX 四国めたん</div>');
      [].forEach.call(b.querySelectorAll("[data-n]"),function(x){x.onclick=function(){open(uid,+x.getAttribute("data-n"));};});
      h.parentNode.insertBefore(b,h.nextSibling);
    }
    [].forEach.call(m.querySelectorAll(".top3 ol,.mnlist,.tw,.plist"),mark);marks();
  },
  leave:function(){uidNow="";hideTip();if(openNow)openNow.close();}
};
})();
